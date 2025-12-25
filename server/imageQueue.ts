import { generateImage } from "./replit_integrations/image/client";

interface QueueResult {
  imageUrl: string;
  wasQueued: boolean;
  queuePosition: number;
}

interface QueuedRequest {
  id: string;
  prompt: string;
  imagePaths: string[];
  base64Images: string[];
  resolve: (value: QueueResult) => void;
  reject: (error: Error) => void;
  addedAt: number;
  wasQueued: boolean;
  queuePosition: number;
}

class ImageGenerationQueue {
  private queue: QueuedRequest[] = [];
  private requestTimestamps: number[] = [];
  private processing = false;
  private readonly MAX_REQUESTS_PER_MINUTE = 10;
  private readonly WINDOW_MS = 60000;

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
    base64Images: string[] = []
  ): Promise<QueueResult> {
    const requestId = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const willNeedToWait = this.queue.length > 0 || !this.canProcessNow();
    const positionInQueue = this.queue.length + 1;

    return new Promise((resolve, reject) => {
      const request: QueuedRequest = {
        id: requestId,
        prompt,
        imagePaths,
        base64Images,
        resolve,
        reject,
        addedAt: Date.now(),
        wasQueued: willNeedToWait,
        queuePosition: positionInQueue,
      };

      this.queue.push(request);
      console.log(`[Queue] Request ${requestId} added. Queue length: ${this.queue.length}, will wait: ${willNeedToWait}`);

      if (!this.processing) {
        this.processQueue();
      }
    });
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

      console.log(`[Queue] Processing request ${request.id}. Remaining in queue: ${this.queue.length}`);

      try {
        this.requestTimestamps.push(Date.now());
        const imageUrl = await generateImage(
          request.prompt,
          request.imagePaths,
          request.base64Images
        );
        request.resolve({
          imageUrl,
          wasQueued: request.wasQueued,
          queuePosition: request.queuePosition,
        });
        console.log(`[Queue] Request ${request.id} completed successfully`);
      } catch (error) {
        console.error(`[Queue] Request ${request.id} failed:`, error);
        
        if (error instanceof Error && error.message.includes("429")) {
          console.log(`[Queue] 429 rate limit hit, waiting 30 seconds before retry...`);
          this.queue.unshift(request);
          await new Promise(r => setTimeout(r, 30000));
        } else {
          request.reject(error instanceof Error ? error : new Error(String(error)));
        }
      }
    }

    this.processing = false;
  }
}

export const imageQueue = new ImageGenerationQueue();
