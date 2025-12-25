import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type CreateAnnouncementRequest } from "@shared/routes";
import { useToast } from "@/hooks/use-toast";

interface CreateAnnouncementParams {
  data: CreateAnnouncementRequest;
  signal?: AbortSignal;
}

export function useCreateAnnouncement() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ data, signal }: CreateAnnouncementParams) => {
      const res = await fetch(api.announcements.create.path, {
        method: api.announcements.create.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal,
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to create announcement");
      }

      return api.announcements.create.responses[201].parse(await res.json());
    },
    onSuccess: () => {
      toast({
        title: "Announcement Created!",
        description: "Your transfer portal graphic is ready.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/announcements"] });
    },
    onError: (error) => {
      if (error.name === "AbortError") {
        return;
      }
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });
}
