declare module 'ffmpeg-static' {
  const ffmpegPath: string | null;
  export default ffmpegPath;
}

declare module 'ffprobe-static' {
  const ffprobeStatic: { path: string };
  export default ffprobeStatic;
}

declare module 'yt-dlp-exec' {
  interface YtDlpOptions {
    [key: string]: string | number | boolean | undefined;
  }
  function youtubedl(url: string, flags?: YtDlpOptions, opts?: Record<string, unknown>): Promise<unknown>;
  export default youtubedl;
}
