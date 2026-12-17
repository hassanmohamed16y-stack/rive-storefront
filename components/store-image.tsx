import Image from "next/image";

const CLOUDINARY_HOST = "res.cloudinary.com";

function isCloudinaryUrl(url: string): boolean {
  try {
    return new URL(url).hostname === CLOUDINARY_HOST;
  } catch {
    return false;
  }
}

interface StoreImageProps {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  /** "high" for the one image that is the LCP element (the hero). */
  fetchPriority?: "high" | "low" | "auto";
}

/**
 * next/image is used for Cloudinary images only (per next.config remotePatterns).
 * Any other host falls back to a plain <img> to avoid runtime errors.
 */
export function StoreImage({ src, alt, className, sizes, priority, fetchPriority }: StoreImageProps) {
  if (isCloudinaryUrl(src)) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes ?? "100vw"}
        priority={priority}
        fetchPriority={fetchPriority}
        className={className}
      />
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- non-Cloudinary hosts are not allowed through next/image
  return <img src={src} alt={alt} className={className} />;
}
