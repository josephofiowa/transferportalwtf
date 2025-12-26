import { useState, useRef, useEffect } from "react";
import { useCreateAnnouncement } from "@/hooks/use-announcements";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { motion, AnimatePresence } from "framer-motion";
import Typewriter from "typewriter-effect";
import { 
  Download, 
  Share2, 
  RefreshCw, 
  Sparkles,
  ArrowRight,
  Mail,
  X
} from "lucide-react";
import { SiX, SiFacebook, SiInstagram } from "react-icons/si";
import { type AnnouncementResponse, type AnnouncementMode } from "@shared/routes";
import { useToast } from "@/hooks/use-toast";
import jackTriceStadium from "@assets/jack_trice_1766633247272.jpeg";

export default function Home() {
  const [mode, setMode] = useState<AnnouncementMode>("leaving");
  const [playerName, setPlayerName] = useState("");
  const [includeGod, setIncludeGod] = useState(true);
  const [includeTeammates, setIncludeTeammates] = useState(true);
  const [includeCoachingStaff, setIncludeCoachingStaff] = useState(true);
  const [includeCommunity, setIncludeCommunity] = useState(true);
  const [includeFamily, setIncludeFamily] = useState(true);
  const [includeSeasonTickets, setIncludeSeasonTickets] = useState(true);
  const [includeTailgate, setIncludeTailgate] = useState(true);
  const [includeFiveStarBridge, setIncludeFiveStarBridge] = useState(true);
  const [customInclusion, setCustomInclusion] = useState("");
  const [userPhoto, setUserPhoto] = useState<File | null>(null);
  const [userPhotoPreview, setUserPhotoPreview] = useState<string | null>(null);
  const [generatedResult, setGeneratedResult] = useState<AnnouncementResponse | null>(null);
  const [queueAhead, setQueueAhead] = useState<number>(0);
  const [isCancelled, setIsCancelled] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [subscribeEmail, setSubscribeEmail] = useState("");
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [subscribeSuccess, setSubscribeSuccess] = useState(false);
  
  const createMutation = useCreateAnnouncement();
  const { toast } = useToast();

  const fetchQueueLength = async (): Promise<number> => {
    try {
      const res = await fetch('/api/queue/length');
      if (res.ok) {
        const data = await res.json();
        return data.length || 0;
      }
    } catch {
      // Ignore errors
    }
    return 0;
  };

  const handleCancel = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsCancelled(true);
    toast({
      title: "Request Cancelled",
      description: "Your announcement request has been cancelled.",
    });
  };

  const runGeneration = async () => {
    // Reset cancelled state and create new AbortController
    setIsCancelled(false);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    
    // Fetch current queue length before starting
    const currentQueueLength = await fetchQueueLength();
    setQueueAhead(currentQueueLength);
    
    // Build inclusion text from checkboxes based on mode
    const inclusions: string[] = [];
    if (mode === "staying") {
      if (includeSeasonTickets) inclusions.push("Keeping My Season Tickets");
      if (includeTailgate) inclusions.push("Never Missing A Tailgate");
      if (includeCommunity) inclusions.push("Cyclones Community");
      if (includeFiveStarBridge) inclusions.push("Five Star Bridge");
    } else {
      if (includeGod) inclusions.push("God");
      if (includeTeammates) inclusions.push("Teammates");
      if (includeCoachingStaff) inclusions.push("Coaching Staff");
      if (includeCommunity) inclusions.push("Cyclones Community");
      if (includeFamily) inclusions.push("Family");
    }
    if (customInclusion.trim()) inclusions.push(customInclusion.trim());
    
    const inclusionText = inclusions.length > 0 
      ? (mode === "staying" ? `Include reasons for staying: ${inclusions.join(", ")}` : `Include thanks to: ${inclusions.join(", ")}`)
      : undefined;
    
    try {
      const result = await createMutation.mutateAsync({
        data: {
          playerName: playerName || undefined,
          inclusionText,
          mode,
          userPhotoBase64: userPhotoPreview || undefined,
        },
        signal: controller.signal,
      });
      setGeneratedResult(result);
    } catch (error) {
      // Error handled in hook (or was cancelled)
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runGeneration();
  };

  const handleTryAgain = async () => {
    if (createMutation.isPending) return;
    setGeneratedResult(null);
    await runGeneration();
  };

  const resizeImage = (file: File, maxSize: number = 800, quality: number = 0.7): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const reader = new FileReader();
      
      reader.onload = (e) => {
        img.onload = () => {
          let width = img.width;
          let height = img.height;
          
          // Calculate new dimensions while maintaining aspect ratio
          if (width > height) {
            if (width > maxSize) {
              height = Math.round((height * maxSize) / width);
              width = maxSize;
            }
          } else {
            if (height > maxSize) {
              width = Math.round((width * maxSize) / height);
              height = maxSize;
            }
          }
          
          // Create canvas and draw resized image
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Could not get canvas context'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          
          // Convert to base64 with compression
          const resizedBase64 = canvas.toDataURL('image/jpeg', quality);
          resolve(resizedBase64);
        };
        img.onerror = () => reject(new Error('Failed to load image'));
        img.src = e.target?.result as string;
      };
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUserPhoto(file);
      try {
        // Resize and compress images to prevent "Request entity too large" errors
        // Max 800px dimension, 70% JPEG quality keeps file size reasonable
        const resizedBase64 = await resizeImage(file, 800, 0.7);
        setUserPhotoPreview(resizedBase64);
      } catch (error) {
        console.error('Error resizing image:', error);
        // Fallback to original if resize fails
        const reader = new FileReader();
        reader.onloadend = () => {
          setUserPhotoPreview(reader.result as string);
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const removePhoto = () => {
    setUserPhoto(null);
    setUserPhotoPreview(null);
  };

  const handleDownload = async () => {
    if (!generatedResult?.imageUrl) return;
    try {
      const response = await fetch(generatedResult.imageUrl);
      const blob = await response.blob();
      
      // Create an image element to load the blob
      const img = new Image();
      img.crossOrigin = 'anonymous';
      
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = URL.createObjectURL(blob);
      });
      
      // Create canvas and draw image with watermark
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      
      if (!ctx) throw new Error('Could not get canvas context');
      
      // Draw the original image
      ctx.drawImage(img, 0, 0);
      
      // Add watermark text
      const fontSize = Math.max(14, Math.floor(canvas.width / 50));
      ctx.font = `500 ${fontSize}px sans-serif`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('transferportal.wtf', 12, canvas.height - 8);
      
      // Store the original blob URL for cleanup
      const originalBlobUrl = img.src;
      
      // Convert canvas to blob and download
      canvas.toBlob((watermarkedBlob) => {
        // Clean up the original blob URL
        URL.revokeObjectURL(originalBlobUrl);
        
        if (!watermarkedBlob) {
          toast({
            title: "Download failed",
            description: "Could not process the image.",
            variant: "destructive"
          });
          return;
        }
        const url = window.URL.createObjectURL(watermarkedBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = generatedResult.playerName 
          ? `transfer-portal-${generatedResult.playerName.replace(/\s+/g, '-').toLowerCase()}.png`
          : 'transfer-portal.png';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      }, 'image/png');
    } catch (error) {
      toast({
        title: "Download failed",
        description: "Could not download the image.",
        variant: "destructive"
      });
    }
  };

  const shareText = "Forever a Cyclone ❤️💛🌪️";
  const pageUrl = window.location.href;

  // Helper to get watermarked image blob
  const getWatermarkedImageBlob = async (): Promise<Blob | null> => {
    if (!generatedResult?.imageUrl) return null;
    try {
      const response = await fetch(generatedResult.imageUrl);
      const blob = await response.blob();
      
      const img = new Image();
      img.crossOrigin = 'anonymous';
      
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = URL.createObjectURL(blob);
      });
      
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      
      if (!ctx) return null;
      
      ctx.drawImage(img, 0, 0);
      
      const fontSize = Math.max(14, Math.floor(canvas.width / 50));
      ctx.font = `500 ${fontSize}px sans-serif`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('transferportal.wtf', 12, canvas.height - 8);
      
      URL.revokeObjectURL(img.src);
      
      return new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), 'image/png');
      });
    } catch {
      return null;
    }
  };

  const handleShareX = async () => {
    // Try Web Share API first (works on mobile with image)
    if (navigator.share && navigator.canShare) {
      const imageBlob = await getWatermarkedImageBlob();
      if (imageBlob) {
        const file = new File([imageBlob], 'announcement.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              text: shareText,
              files: [file],
            });
            return;
          } catch { /* User cancelled or error */ }
        }
      }
    }
    // Fallback to X intent URL
    toast({
      title: "Share on X",
      description: "Download the image and attach it to your post!",
    });
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    handleDownload();
  };

  const handleShareFacebook = async () => {
    // Try Web Share API first
    if (navigator.share && navigator.canShare) {
      const imageBlob = await getWatermarkedImageBlob();
      if (imageBlob) {
        const file = new File([imageBlob], 'announcement.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              text: shareText,
              files: [file],
            });
            return;
          } catch { /* User cancelled or error */ }
        }
      }
    }
    // Fallback
    toast({
      title: "Share on Facebook",
      description: "Download the image and upload it to your post!",
    });
    const url = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl)}&quote=${encodeURIComponent(shareText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    handleDownload();
  };

  const handleShareInstagram = () => {
    toast({
      title: "Share on Instagram",
      description: "Image downloaded! Open Instagram and create a new post with this image.",
    });
    handleDownload();
  };

  const handleShareEmail = () => {
    toast({
      title: "Share via Email",
      description: "Image downloaded! Attach it to your email.",
    });
    const subject = encodeURIComponent("Check out my Iowa State announcement!");
    const body = encodeURIComponent(`${shareText}\n\n(Image attached)`);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
    handleDownload();
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subscribeEmail || isSubscribing) return;
    
    setIsSubscribing(true);
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: subscribeEmail }),
      });
      
      if (res.ok) {
        setSubscribeSuccess(true);
        setSubscribeEmail("");
        toast({
          title: "Subscribed!",
          description: "You'll be notified when limits reset.",
        });
      } else {
        const data = await res.json();
        toast({
          title: "Subscription Failed",
          description: data.message || "Please try again.",
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error",
        description: "Failed to subscribe. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubscribing(false);
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden">
      {/* Service Status Banner */}
      <div className="w-full bg-yellow-100/70 text-black py-2 px-4 text-center text-sm">
        12-25-2025 9:10 PM CT Update: Experiencing minor service disruptions, getting more capacity. You may need to retry. Tip the creator{" "}
        <a 
          href="https://buymeacoffee.com/josephofiowa" 
          target="_blank" 
          rel="noopener noreferrer"
          className="underline font-semibold"
          data-testid="link-support"
        >here</a>.
      </div>
      {/* Hero Section */}
      <section className="relative w-full pt-16 pb-8 px-4 flex flex-col items-center justify-center text-center space-y-6">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="relative z-10 max-w-4xl mx-auto"
        >
          <div className="inline-flex items-center justify-center p-2 mb-6 rounded-full bg-secondary/10 border border-secondary/20 backdrop-blur-sm">
            <span className="text-secondary font-bold tracking-wider text-sm uppercase">Official Transfer Portal Generator</span>
          </div>
          
          <h1 className="text-6xl md:text-8xl font-black mb-4 tracking-tighter leading-[0.9] whitespace-nowrap flex-wrap">
            <span className="text-gradient-cardinal">CYCLONE</span>{" "}
            <span className="text-white">NATION</span>
          </h1>
          
          <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto font-light">
            Leaving? Staying? Generate your slop announcement in seconds.
          </p>
        </motion.div>
      </section>

      {/* Quota Exhausted Notice - COMMENTED OUT
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 mb-8">
        <Card className="glass-panel overflow-hidden relative border-primary/30">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-secondary to-primary" />
          <CardContent className="p-6 text-center">
            <h3 className="text-2xl font-bold text-primary mb-3">⚠️ December 25, 2025 Quota Fully Exhausted</h3>
            <p className="text-muted-foreground mb-4">
              250/250 announcements generated for December 25. Want to be first to know when limits reset on December 26? Enter your email.
            </p>
            {subscribeSuccess ? (
              <p className="text-secondary"><span className="font-bold">We Will</span> notify you.</p>
            ) : (
              <form onSubmit={handleSubscribe} className="flex flex-col sm:flex-row gap-3 justify-center items-center max-w-md mx-auto">
                <Input
                  type="email"
                  placeholder="your@email.com"
                  value={subscribeEmail}
                  onChange={(e) => setSubscribeEmail(e.target.value)}
                  className="flex-1"
                  required
                  data-testid="input-subscribe-email"
                />
                <Button 
                  type="submit" 
                  disabled={isSubscribing}
                  data-testid="button-subscribe"
                >
                  {isSubscribing ? "Subscribing..." : "Notify Me"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
      */}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
          
          {/* Form Section */}
          <motion.div
            initial={{ opacity: 0, x: -50 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2, duration: 0.6 }}
            className="w-full"
          >
            <Card className="glass-panel overflow-hidden relative">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-secondary to-primary" />
              <CardContent className="p-8">
                <div className="mb-4">
                  <h2 className="text-3xl font-bold text-white mb-1">Create Announcement</h2>
                  <p className="text-muted-foreground">Fill in the details below to generate your personalized graphic.</p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                  {/* Mode Toggle */}
                  <div className="space-y-2">
                    <label className="text-xl font-bold text-secondary uppercase tracking-wider block">Mode</label>
                    <div className="inline-flex p-1 rounded-lg bg-gradient-to-r from-[#C8102E] via-[#F1BE48] to-[#C8102E]">
                      <button
                        type="button"
                        onClick={() => {
                          setMode("leaving");
                          setUserPhoto(null);
                          setUserPhotoPreview(null);
                        }}
                        className={`px-6 py-2 rounded-md font-bold text-sm uppercase tracking-wider transition-all ${
                          mode === "leaving"
                            ? "bg-background text-foreground shadow-md"
                            : "bg-transparent text-white/90"
                        }`}
                        data-testid="toggle-leaving"
                      >
                        Leaving
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode("staying")}
                        className={`px-6 py-2 rounded-md font-bold text-sm uppercase tracking-wider transition-all ${
                          mode === "staying"
                            ? "bg-background text-foreground shadow-md"
                            : "bg-transparent text-white/90"
                        }`}
                        data-testid="toggle-staying"
                      >
                        Staying
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xl font-bold text-secondary uppercase tracking-wider">Name</label>
                    <Input
                      placeholder={mode === "staying" ? "e.g. Jake Brend" : "e.g. Rocco Becht"}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      className="text-lg font-display tracking-wide"
                    />
                  </div>

                  <div className="space-y-3">
                    <label className="text-xl font-bold text-secondary uppercase tracking-wider">Include</label>
                    <div className="space-y-3">
                      {mode === "staying" ? (
                        <>
                          <div className="flex items-center gap-2">
                            <Checkbox 
                              id="include-season-tickets" 
                              checked={includeSeasonTickets} 
                              onCheckedChange={(checked) => setIncludeSeasonTickets(checked === true)}
                              data-testid="checkbox-season-tickets"
                            />
                            <label htmlFor="include-season-tickets" className="text-sm text-foreground cursor-pointer">Keeping My Season Tickets</label>
                          </div>
                          <div className="flex items-center gap-2">
                            <Checkbox 
                              id="include-tailgate" 
                              checked={includeTailgate} 
                              onCheckedChange={(checked) => setIncludeTailgate(checked === true)}
                              data-testid="checkbox-tailgate"
                            />
                            <label htmlFor="include-tailgate" className="text-sm text-foreground cursor-pointer">Never Missing A Tailgate</label>
                          </div>
                          <div className="flex items-center gap-2">
                            <Checkbox 
                              id="include-community" 
                              checked={includeCommunity} 
                              onCheckedChange={(checked) => setIncludeCommunity(checked === true)}
                              data-testid="checkbox-community"
                            />
                            <label htmlFor="include-community" className="text-sm text-foreground cursor-pointer">Cyclones Community</label>
                          </div>
                          <div className="flex items-center gap-2">
                            <Checkbox 
                              id="include-five-star-bridge" 
                              checked={includeFiveStarBridge} 
                              onCheckedChange={(checked) => setIncludeFiveStarBridge(checked === true)}
                              data-testid="checkbox-five-star-bridge"
                            />
                            <label htmlFor="include-five-star-bridge" className="text-sm text-foreground cursor-pointer">Five Star Bridge</label>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-2">
                            <Checkbox 
                              id="include-god" 
                              checked={includeGod} 
                              onCheckedChange={(checked) => setIncludeGod(checked === true)}
                              data-testid="checkbox-god"
                            />
                            <label htmlFor="include-god" className="text-sm text-foreground cursor-pointer">God</label>
                          </div>
                          <div className="flex items-center gap-2">
                            <Checkbox 
                              id="include-teammates" 
                              checked={includeTeammates} 
                              onCheckedChange={(checked) => setIncludeTeammates(checked === true)}
                              data-testid="checkbox-teammates"
                            />
                            <label htmlFor="include-teammates" className="text-sm text-foreground cursor-pointer">Teammates</label>
                          </div>
                          <div className="flex items-center gap-2">
                            <Checkbox 
                              id="include-coaching" 
                              checked={includeCoachingStaff} 
                              onCheckedChange={(checked) => setIncludeCoachingStaff(checked === true)}
                              data-testid="checkbox-coaching"
                            />
                            <label htmlFor="include-coaching" className="text-sm text-foreground cursor-pointer">Coaching Staff</label>
                          </div>
                          <div className="flex items-center gap-2">
                            <Checkbox 
                              id="include-community" 
                              checked={includeCommunity} 
                              onCheckedChange={(checked) => setIncludeCommunity(checked === true)}
                              data-testid="checkbox-community"
                            />
                            <label htmlFor="include-community" className="text-sm text-foreground cursor-pointer">Cyclones Community</label>
                          </div>
                          <div className="flex items-center gap-2">
                            <Checkbox 
                              id="include-family" 
                              checked={includeFamily} 
                              onCheckedChange={(checked) => setIncludeFamily(checked === true)}
                              data-testid="checkbox-family"
                            />
                            <label htmlFor="include-family" className="text-sm text-foreground cursor-pointer">Family</label>
                          </div>
                        </>
                      )}
                      <div className="flex items-center gap-2">
                        <Checkbox 
                          id="include-custom" 
                          checked={customInclusion.trim().length > 0}
                          onCheckedChange={(checked) => {
                            if (!checked) setCustomInclusion("");
                          }}
                          data-testid="checkbox-custom"
                        />
                        <Input
                          placeholder={mode === "staying" ? "Other (e.g. Cyclone Larry, Busch Light)" : "Other (e.g. specific person or group)"}
                          value={customInclusion}
                          onChange={(e) => setCustomInclusion(e.target.value)}
                          className="text-sm flex-1"
                          data-testid="input-custom-inclusion"
                        />
                      </div>
                    </div>
                  </div>

                  {mode === "staying" && (
                    <div className="space-y-2">
                      <label className="text-xl font-bold text-secondary uppercase tracking-wider">Photo (Optional)</label>
                      <p className="text-white text-sm mb-3">Be the star in your poster</p>
                      
                      {userPhotoPreview ? (
                        <div className="relative inline-block">
                          <img 
                            src={userPhotoPreview} 
                            alt="Your photo" 
                            className="w-32 h-32 object-cover rounded-lg border-2 border-secondary"
                            data-testid="img-user-photo-preview"
                          />
                          <button
                            type="button"
                            onClick={removePhoto}
                            className="absolute -top-2 -right-2 w-6 h-6 bg-primary text-white rounded-full flex items-center justify-center text-sm font-bold"
                            data-testid="button-remove-photo"
                          >
                            X
                          </button>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-secondary/50 rounded-lg cursor-pointer hover:border-secondary transition-colors">
                          <div className="flex flex-col items-center justify-center pt-5 pb-6">
                            <svg className="w-8 h-8 mb-2 text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                            </svg>
                            <p className="text-sm text-muted-foreground">Click to upload photo</p>
                          </div>
                          <input 
                            type="file" 
                            className="hidden" 
                            accept="image/*"
                            onChange={handlePhotoChange}
                            data-testid="input-user-photo"
                          />
                        </label>
                      )}
                    </div>
                  )}

                  <Button 
                    type="submit" 
                    size="lg" 
                    className="w-full relative overflow-hidden group"
                    disabled={createMutation.isPending}
                  >
                    <span className="relative z-10 flex items-center justify-center gap-2">
                      {createMutation.isPending ? (
                        <>
                          <Sparkles className="w-5 h-5 animate-spin" />
                          Generating Magic...
                        </>
                      ) : (
                        <>
                          Create Announcement
                          <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                        </>
                      )}
                    </span>
                    <div className="absolute inset-0 bg-gradient-to-r from-primary via-red-600 to-primary opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                  </Button>
                </form>
              </CardContent>
            </Card>
          </motion.div>

          {/* Preview Section */}
          <motion.div
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.4, duration: 0.6 }}
            className="w-full min-h-[500px]"
          >
            <AnimatePresence mode="wait">
              {!generatedResult && !createMutation.isPending && (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="h-full min-h-[500px] border-2 border-dashed border-white/10 rounded-3xl flex flex-col items-center justify-center p-12 text-center bg-black/20"
                >
                  <h3 className="text-2xl font-bold text-white/50 mb-2">Ready to Generate</h3>
                  <p className="text-white/30 max-w-xs">Your custom announcement graphic will appear here.</p>
                </motion.div>
              )}

              {createMutation.isPending && (
                <motion.div
                  key="loading"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="h-full min-h-[500px] glass-panel rounded-3xl flex flex-col items-center justify-center p-12 text-center relative overflow-hidden"
                >
                  <div className="absolute inset-0 bg-cover bg-center opacity-20" style={{ backgroundImage: `url(${jackTriceStadium})` }} />
                  
                  <div className="relative z-10 w-full max-w-md">
                    <div className="mb-8 font-mono text-secondary text-lg">
                      <Typewriter
                        options={{
                          strings: [
                            'Trusting the process...',
                            'Analyzing player stats...',
                            'Consulting Coach Campbell...',
                            'Drafting heartfelt message...',
                            'Talking with Coach Rogers...',
                            'Rendering final graphic...',
                            'Respecting the decision...'
                          ],
                          autoStart: true,
                          loop: true,
                          delay: 50,
                        }}
                      />
                    </div>
                    <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
                      <motion.div 
                        className="h-full bg-gradient-to-r from-secondary to-primary"
                        initial={{ width: "0%" }}
                        animate={{ width: "100%" }}
                        transition={{ duration: 8, ease: "linear", repeat: Infinity }}
                      />
                    </div>
                    
                    {queueAhead >= 5 && (
                      <div className="mt-8 p-4 bg-amber-500/20 border border-amber-500/30 rounded-lg space-y-4">
                        <p className="text-amber-200 text-sm text-center">
                          You are #{queueAhead + 1} in the queue. Please wait while we process requests ahead of you.
                        </p>
                        
                        <div className="flex flex-wrap items-center justify-center gap-3">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleCancel}
                            className="border-amber-500/50 text-amber-100"
                            data-testid="button-cancel-request"
                          >
                            <X className="w-4 h-4 mr-1" />
                            Cancel
                          </Button>
                          
                          <a 
                            href="https://buymeacoffee.com/josephofiowa" 
                            target="_blank" 
                            rel="noopener noreferrer"
                            data-testid="link-tip-queue"
                          >
                            <Button
                              variant="secondary"
                              size="sm"
                              className="bg-amber-500/30 text-amber-100"
                            >
                              Tip $5 to help keep this app free
                            </Button>
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {generatedResult && (
                <motion.div
                  key="result"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="space-y-6"
                >
                  <div className="glass-panel p-2 rounded-2xl shadow-2xl overflow-hidden">
                    <div className="relative w-full bg-black/50 rounded-xl overflow-hidden">
                      <img 
                        src={generatedResult.imageUrl} 
                        alt="Generated Announcement" 
                        className="w-full h-auto object-contain"
                      />
                      <span className="absolute bottom-2 left-3 text-white/40 text-xs font-medium pointer-events-none select-none">
                        transferportal.wtf
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <Button 
                      variant="secondary" 
                      className="w-full" 
                      onClick={handleDownload}
                    >
                      <Download className="w-4 h-4 mr-2" />
                      Download
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button 
                          variant="outline" 
                          className="w-full border-white/10"
                          data-testid="button-share"
                        >
                          <Share2 className="w-4 h-4 mr-2" />
                          Share
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem onClick={handleShareX} data-testid="share-x">
                          <SiX className="w-4 h-4 mr-2" />
                          Share on X
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={handleShareFacebook} data-testid="share-facebook">
                          <SiFacebook className="w-4 h-4 mr-2" />
                          Share on Facebook
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={handleShareInstagram} data-testid="share-instagram">
                          <SiInstagram className="w-4 h-4 mr-2" />
                          Share on Instagram
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={handleShareEmail} data-testid="share-email">
                          <Mail className="w-4 h-4 mr-2" />
                          Share via Email
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  
                  <Button 
                    variant="ghost" 
                    className="w-full text-muted-foreground hover:text-white"
                    onClick={handleTryAgain}
                    disabled={createMutation.isPending}
                  >
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Try Again
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

        </div>
      </div>

      {/* Footer */}
      <footer className="w-full pt-8 pb-4 px-4 text-center border-t border-white/10 mt-12">
        <p className="text-muted-foreground text-sm mb-2">
          ISU football NIL is{" "}
          <a 
            href="https://www.wewillcollective.com/donate" 
            target="_blank" 
            rel="noopener noreferrer"
            className="text-secondary underline underline-offset-2"
            data-testid="link-nil-donate"
          >
            here
          </a>.
        </p>
        <p className="text-muted-foreground text-sm">
          Made with{" "}
          <a 
            href="https://buymeacoffee.com/josephofiowa" 
            target="_blank" 
            rel="noopener noreferrer"
            data-testid="link-creator-support"
          >
            🌽
          </a>
          . © 2025
        </p>
      </footer>
    </div>
  );
}
