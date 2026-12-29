/** 仅为公开的文章配图存副本。头像、网页自定义地址、任意重定向都不走这个入口。 */
export function supportedPicture(url: URL): boolean {
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  if (url.hostname === "pbs.twimg.com") {
    return /^\/(?:media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\//.test(url.pathname);
  }
  return /^(?:mmbiz|mmbiz\d+)\.qpic\.cn$/.test(url.hostname) ||
    /^(?:sns-webpic|sns-img|sns-na-i|sns-bak|ci|sns-video|sns-pic)[\w-]*\.xhscdn\.com$/.test(url.hostname);
}

export function canCopyPicture(src: string): boolean {
  try { return supportedPicture(new URL(src)); } catch { return false; }
}

export const MAX_PICTURES_PER_COPY = 18;
export const IMAGE_COPY_HINT = "微信、小红书和 X 的支持配图将存到你的图片库。持有副本地址的人可查看图片，文章权限不变。";
