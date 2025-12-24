import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type CreateAnnouncementRequest } from "@shared/routes";
import { useToast } from "@/hooks/use-toast";

export function useCreateAnnouncement() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (data: CreateAnnouncementRequest) => {
      // For create operations, we post to the path
      const res = await fetch(api.announcements.create.path, {
        method: api.announcements.create.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to create announcement");
      }

      // Parse response with Zod schema
      return api.announcements.create.responses[201].parse(await res.json());
    },
    onSuccess: () => {
      toast({
        title: "Announcement Created!",
        description: "Your transfer portal graphic is ready.",
      });
      // Invalidate queries if we had a list, but we mainly just need the return value here
      queryClient.invalidateQueries({ queryKey: ["/api/announcements"] });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });
}
