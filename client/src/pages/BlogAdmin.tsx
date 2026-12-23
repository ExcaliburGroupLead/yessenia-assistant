import DashboardLayout from "@/components/DashboardLayout";
import ImageUploadField from "@/components/ImageUploadField";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { format } from "date-fns";
import { ExternalLink, FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

type Draft = {
  id: number | null;
  title: string;
  excerpt: string;
  content: string;
  coverImageUrl: string | null;
  published: boolean;
};

const EMPTY: Draft = { id: null, title: "", excerpt: "", content: "", coverImageUrl: null, published: false };

/** Owner-written educational posts; published ones appear on the public /blog. */
export default function BlogAdmin() {
  const { data: posts, isLoading } = trpc.blog.list.useQuery();
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<Draft | null>(null);

  const invalidate = () => {
    utils.blog.list.invalidate();
    utils.blogPublic.list.invalidate();
  };
  const createMutation = trpc.blog.create.useMutation({
    onSuccess: () => { invalidate(); setDraft(null); toast.success("Post saved"); },
    onError: (e) => toast.error(e.message),
  });
  const updateMutation = trpc.blog.update.useMutation({
    onSuccess: () => { invalidate(); setDraft(null); toast.success("Post updated"); },
    onError: (e) => toast.error(e.message),
  });
  const deleteMutation = trpc.blog.delete.useMutation({
    onSuccess: () => { invalidate(); toast.success("Post deleted"); },
    onError: (e) => toast.error(e.message),
  });

  const save = () => {
    if (!draft) return;
    if (draft.id == null) {
      createMutation.mutate({
        title: draft.title,
        excerpt: draft.excerpt || undefined,
        content: draft.content,
        coverImageUrl: draft.coverImageUrl ?? undefined,
        published: draft.published,
      });
    } else {
      updateMutation.mutate({
        id: draft.id,
        title: draft.title,
        excerpt: draft.excerpt || null,
        content: draft.content,
        coverImageUrl: draft.coverImageUrl,
        published: draft.published,
      });
    }
  };

  return (
    <DashboardLayout>
      <div className="flex flex-col h-full">
        <div className="border-b px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight" style={{ fontFamily: "'Cormorant Garamond', serif" }}>Blog</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Educational posts for your clients — published ones appear on the website.
            </p>
          </div>
          <Button size="sm" className="gap-1.5" onClick={() => setDraft({ ...EMPTY })}>
            <Plus className="h-3.5 w-3.5" /> New Post
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
          ) : !posts?.length ? (
            <Card className="border-dashed"><CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <FileText className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-medium mb-1">No posts yet</p>
              <p className="text-xs text-muted-foreground max-w-sm">
                Write about recovery, stretching, cupping — the things clients always ask. Posts show
                on the website and help people find you.
              </p>
            </CardContent></Card>
          ) : (
            <div className="space-y-3">
              {posts.map((p) => (
                <Card key={p.id}>
                  <CardContent className="p-4 flex items-center gap-4">
                    {p.coverImageUrl ? (
                      <img src={p.coverImageUrl} alt="" className="h-12 w-12 rounded-lg object-cover shrink-0" />
                    ) : (
                      <div className="h-12 w-12 rounded-lg bg-secondary flex items-center justify-center shrink-0">
                        <FileText className="h-4.5 w-4.5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{p.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {p.published && p.publishedAt
                          ? `Published ${format(new Date(p.publishedAt), "MMM d, yyyy")}`
                          : `Draft · edited ${format(new Date(p.updatedAt), "MMM d")}`}
                      </p>
                    </div>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded ${p.published ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-600"}`}>
                      {p.published ? "Published" : "Draft"}
                    </span>
                    {p.published && (
                      <Button variant="ghost" size="sm" className="h-7 px-2" asChild>
                        <a href={`/blog/${p.slug}`} target="_blank" rel="noreferrer" title="View on site">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    )}
                    <Button
                      variant="outline" size="sm" className="h-7 gap-1 text-xs"
                      onClick={() => setDraft({
                        id: p.id,
                        title: p.title,
                        excerpt: p.excerpt ?? "",
                        content: p.content,
                        coverImageUrl: p.coverImageUrl,
                        published: p.published,
                      })}
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </Button>
                    <Button
                      variant="ghost" size="sm" className="h-7 px-2 text-danger hover:text-danger"
                      onClick={() => {
                        if (window.confirm(`Delete "${p.title}"? This can't be undone.`)) {
                          deleteMutation.mutate({ id: p.id });
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{draft?.id == null ? "New Post" : "Edit Post"}</DialogTitle>
            </DialogHeader>
            {draft && (
              <div className="space-y-4 pt-2">
                <div>
                  <Label htmlFor="blogadmin-title" className="text-sm">Title</Label>
                  <Input id="blogadmin-title"
                    className="mt-1.5"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    placeholder="e.g., Why your hips are tighter than you think"
                  />
                </div>
                <div>
                  <Label className="text-sm">Cover photo (optional)</Label>
                  <div className="mt-1.5">
                    <ImageUploadField
                      value={draft.coverImageUrl}
                      onChange={(url) => setDraft({ ...draft, coverImageUrl: url })}
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="blogadmin-teaser" className="text-sm">Short teaser (optional — shown on the blog list)</Label>
                  <Input id="blogadmin-teaser"
                    className="mt-1.5"
                    value={draft.excerpt}
                    onChange={(e) => setDraft({ ...draft, excerpt: e.target.value })}
                    placeholder="One or two sentences"
                  />
                </div>
                <div>
                  <Label htmlFor="blogadmin-post" className="text-sm">Post</Label>
                  <Textarea id="blogadmin-post"
                    className="mt-1.5 min-h-[280px]"
                    value={draft.content}
                    onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                    placeholder="Write naturally — a blank line starts a new paragraph."
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="text-sm font-medium">Publish to the website</p>
                    <p className="text-xs text-muted-foreground">Off = private draft only you can see.</p>
                  </div>
                  <Switch aria-label="Publish post"
                    checked={draft.published}
                    onCheckedChange={(v) => setDraft({ ...draft, published: v })}
                  />
                </div>
                <Button
                  className="w-full"
                  disabled={!draft.title.trim() || !draft.content.trim() || createMutation.isPending || updateMutation.isPending}
                  onClick={save}
                >
                  {draft.published ? "Save & Publish" : "Save Draft"}
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
