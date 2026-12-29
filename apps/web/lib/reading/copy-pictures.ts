export interface PictureCopy {
  saved: number;
  remaining: number;
  content: string;
  cover_image: string | null;
}

export async function copyPictures(id: string): Promise<PictureCopy> {
  const response = await fetch("/api/reading-items/" + encodeURIComponent(id) + "/pictures", {
    method: "POST", headers: { "X-Copy-Pictures": "1" },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.saved || !data?.content) {
    throw new Error(data?.error || "未能确认配图备份，请在文章中重试");
  }
  return data;
}

export function pictureCopySummary({ saved, remaining }: PictureCopy) {
  return "已备份 " + saved + " 张图" + (remaining ? "，另有 " + remaining + " 张仍用原图链接" : "");
}
