import { useState } from 'react';
import { ImageOff, VideoOff } from 'lucide-react';
import type { StatusContentType } from '@/types/automation';

type MediaPreviewProps = {
  contentType: StatusContentType;
  messageText: string;
  mediaUrl: string | null;
  bgColor?: string;
  variant?: 'status' | 'chat';
};

export function MediaPreview({
  contentType,
  messageText,
  mediaUrl,
  bgColor = '#0F766E',
  variant = 'status',
}: MediaPreviewProps) {
  const [mediaError, setMediaError] = useState(false);

  if (contentType === 'text' || !mediaUrl) {
    if (variant === 'chat') {
      return (
        <div className="rounded-lg border bg-muted/40 p-3">
          <div className="ml-auto max-w-[85%] rounded-lg rounded-tr-none bg-primary px-3.5 py-2 text-sm text-primary-foreground shadow-sm">
            <p className="whitespace-pre-wrap break-words">
              {messageText || 'Live WhatsApp group message preview'}
            </p>
          </div>
        </div>
      );
    }

    return (
      <div
        className="flex min-h-[120px] items-center justify-center rounded-lg border p-6 text-center text-sm font-medium text-white shadow-inner"
        style={{ backgroundColor: bgColor }}
      >
        <p className="whitespace-pre-wrap break-words">
          {messageText || 'Live WhatsApp Status preview'}
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border bg-muted/30">
      <div className="flex max-h-60 min-h-[140px] items-center justify-center bg-muted/60">
        {contentType === 'image' ? (
          mediaError ? (
            <div className="flex flex-col items-center gap-1.5 p-4 text-xs text-muted-foreground">
              <ImageOff className="h-6 w-6" />
              <span>Unable to load image preview from URL</span>
            </div>
          ) : (
            <img
              key={mediaUrl}
              src={mediaUrl}
              alt="WhatsApp media preview"
              className="max-h-60 w-full object-contain"
              onError={() => setMediaError(true)}
              onLoad={() => setMediaError(false)}
            />
          )
        ) : mediaError ? (
          <div className="flex flex-col items-center gap-1.5 p-4 text-xs text-muted-foreground">
            <VideoOff className="h-6 w-6" />
            <span>Unable to load video preview from URL</span>
          </div>
        ) : (
          <video
            key={mediaUrl}
            src={mediaUrl}
            controls
            className="max-h-60 w-full bg-black"
            onError={() => setMediaError(true)}
            onLoadedData={() => setMediaError(false)}
          />
        )}
      </div>
      {messageText && (
        <div className="border-t bg-card px-3.5 py-2.5 text-sm">
          <p className="whitespace-pre-wrap break-words">{messageText}</p>
        </div>
      )}
    </div>
  );
}
