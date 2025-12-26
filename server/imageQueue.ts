import { generateImage } from "./replit_integrations/image/client";

interface QueueResult {
  imageUrl: string;
  wasQueued: boolean;
  queuePosition: number;
  requestId: string;
}

interface QueuedRequest {
  id: string;
  userId: string | null; // Session ID for per-user request replacement
  prompt: string;
  imagePaths: string[];
  base64Images: string[];
  resolve: (value: QueueResult) => void;
  reject: (error: Error) => void;
  addedAt: number;
  wasQueued: boolean;
  queuePosition: number;
  cancelled: boolean;
  retryCount: number;
}

class ImageGenerationQueue {
  private queue: QueuedRequest[] = [];
  private requestTimestamps: number[] = [];
  private processing = false;
  private readonly MAX_REQUESTS_PER_MINUTE = 5;
  private readonly WINDOW_MS = 60000;
  private readonly MAX_RETRIES = 3;
  private readonly RETRY_DELAY_MS = 15000; // 15 seconds between retries
  private readonly REQUEST_SPACING_MS = 3000; // 3 seconds between requests
  private activeRequests: Map<string, QueuedRequest> = new Map();

  private cleanOldTimestamps(): void {
    const now = Date.now();
    this.requestTimestamps = this.requestTimestamps.filter(
      ts => now - ts < this.WINDOW_MS
    );
  }

  private canProcessNow(): boolean {
    this.cleanOldTimestamps();
    return this.requestTimestamps.length < this.MAX_REQUESTS_PER_MINUTE;
  }

  private getWaitTime(): number {
    this.cleanOldTimestamps();
    if (this.requestTimestamps.length < this.MAX_REQUESTS_PER_MINUTE) return 0;
    
    if (this.requestTimestamps.length === 0) return 0;
    
    const oldestTimestamp = this.requestTimestamps[0];
    const waitTime = this.WINDOW_MS - (Date.now() - oldestTimestamp) + 100;
    return Math.max(0, waitTime);
  }

  async enqueue(
    prompt: string,
    imagePaths: string[] = [],
    base64Images: string[] = [],
    onEnqueued?: (requestId: string) => void,
    userId?: string | null
  ): Promise<QueueResult> {
    const requestId = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Cancel any previous pending request from this user
    if (userId) {
      this.cancelByUser(userId);
    }
    
    const willNeedToWait = this.queue.length > 0 || !this.canProcessNow();
    const positionInQueue = this.queue.length + 1;

    return new Promise((resolve, reject) => {
      const request: QueuedRequest = {
        id: requestId,
        userId: userId || null,
        prompt,
        imagePaths,
        base64Images,
        resolve,
        reject,
        addedAt: Date.now(),
        wasQueued: willNeedToWait,
        queuePosition: positionInQueue,
        cancelled: false,
        retryCount: 0,
      };

      this.queue.push(request);
      this.activeRequests.set(requestId, request);
      console.log(`[Queue] Request ${requestId} added. Queue length: ${this.queue.length}, will wait: ${willNeedToWait}`);

      // Notify caller of requestId immediately so they can cancel if needed
      if (onEnqueued) {
        onEnqueued(requestId);
      }

      if (!this.processing) {
        this.processQueue();
      }
    });
  }

  cancelRequest(requestId: string): boolean {
    const request = this.activeRequests.get(requestId);
    if (!request) {
      console.log(`[Queue] Cancel request ${requestId} not found`);
      return false;
    }

    request.cancelled = true;
    this.activeRequests.delete(requestId);
    
    const index = this.queue.findIndex(r => r.id === requestId);
    if (index !== -1) {
      this.queue.splice(index, 1);
      console.log(`[Queue] Request ${requestId} cancelled and removed from queue`);
    }
    
    request.reject(new Error("Request cancelled by user"));
    return true;
  }

  cancelByUser(userId: string): number {
    let cancelledCount = 0;
    
    // Find all requests from this user
    const userRequests = this.queue.filter(r => r.userId === userId);
    
    for (const request of userRequests) {
      request.cancelled = true;
      this.activeRequests.delete(request.id);
      
      const index = this.queue.findIndex(r => r.id === request.id);
      if (index !== -1) {
        this.queue.splice(index, 1);
      }
      
      request.reject(new Error("Request replaced by new submission"));
      cancelledCount++;
      console.log(`[Queue] Request ${request.id} from user ${userId} replaced by new submission`);
    }
    
    if (cancelledCount > 0) {
      console.log(`[Queue] Cancelled ${cancelledCount} previous request(s) from user ${userId}`);
    }
    
    return cancelledCount;
  }

  getQueueStatus(requestId: string): { position: number; total: number } | null {
    const index = this.queue.findIndex(r => r.id === requestId);
    if (index === -1) {
      return null;
    }
    return {
      position: index + 1,
      total: this.queue.length,
    };
  }

  getQueueLength(): number {
    return this.queue.length;
  }

  private async processQueue(): Promise<void> {
    if (this.processing) return;

    this.processing = true;

    while (this.queue.length > 0) {
      const waitTime = this.getWaitTime();
      
      if (waitTime > 0) {
        console.log(`[Queue] Rate limit reached (${this.requestTimestamps.length}/${this.MAX_REQUESTS_PER_MINUTE} in last minute). Waiting ${Math.ceil(waitTime / 1000)}s...`);
        await new Promise(r => setTimeout(r, waitTime));
        this.cleanOldTimestamps();
      }

      const request = this.queue.shift();
      if (!request) continue;

      if (request.cancelled) {
        console.log(`[Queue] Skipping cancelled request ${request.id}`);
        this.activeRequests.delete(request.id);
        continue;
      }

      console.log(`[Queue] Processing request ${request.id}. Remaining in queue: ${this.queue.length}`);

      try {
        this.requestTimestamps.push(Date.now());
        const imageUrl = await generateImage(
          request.prompt,
          request.imagePaths,
          request.base64Images
        );
        this.activeRequests.delete(request.id);
        request.resolve({
          imageUrl,
          wasQueued: request.wasQueued,
          queuePosition: request.queuePosition,
          requestId: request.id,
        });
        console.log(`[Queue] Request ${request.id} completed successfully`);
        
        // Add spacing between requests to avoid bursts
        if (this.queue.length > 0) {
          console.log(`[Queue] Spacing: waiting ${this.REQUEST_SPACING_MS / 1000}s before next request...`);
          await new Promise(r => setTimeout(r, this.REQUEST_SPACING_MS));
        }
      } catch (error) {
        console.error(`[Queue] Request ${request.id} failed:`, error);
        
        const is429 = error instanceof Error && (error.message.includes("429") || error.message.includes("RESOURCE_EXHAUSTED"));
        
        if (is429 && request.retryCount < this.MAX_RETRIES) {
          request.retryCount++;
          console.log(`[Queue] 429 rate limit hit, retry ${request.retryCount}/${this.MAX_RETRIES}. Waiting ${this.RETRY_DELAY_MS / 1000} seconds...`);
          this.queue.unshift(request);
          await new Promise(r => setTimeout(r, this.RETRY_DELAY_MS));
        } else if (is429) {
          console.log(`[Queue] Request ${request.id} failed after ${this.MAX_RETRIES} retries due to rate limiting`);
          this.activeRequests.delete(request.id);
          request.reject(new Error("RATE_LIMIT_EXCEEDED: Generation failed due to high demand. Please try again later."));
        } else {
          this.activeRequests.delete(request.id);
          request.reject(error instanceof Error ? error : new Error(String(error)));
        }
      }
    }

    this.processing = false;
  }
}

export const imageQueue = new ImageGenerationQueue();
