export const imgUrlTransformer = (url?: string, mode: "grid" | "thumb" | "main" = "thumb") => {
    if (!url) return;
    const u = new URL(url);
    const base = "/cdn-cgi/image";
    const params = {
        grid: 'width=400,quality=70,fit=cover,format=auto',
        thumb: 'width=140,height=140,fit=cover,quality=70,format=auto',
        main: 'width=1400,quality=85,fit=contain,format=auto'
    }[mode];

    return `${u.origin}${base}/${params}${u.pathname}`
}

export const isVideoUrl = (url: string) => /\.(mp4|webm|mov)$/i.test(url);

// Opening frames are often black, so previews use a frame slightly into the video.
export const videoPreviewTime = 1;

// The media fragment makes the browser load and display that frame without playing.
export const videoPreviewUrl = (url: string) => `${url}#t=${videoPreviewTime}`;
