import Image, { type ImageProps } from "next/image";

const STORAGE = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`;

/** Ảnh quản trị viên tải lên (Supabase Storage), tự thu nhỏ theo màn hình. Ảnh ở nơi khác thì hiện nguyên bản, vì Next chỉ xử lý nguồn đã khai báo. */
export function StoredImage({ src, alt, ...rest }: Omit<ImageProps, "src"> & { src: string }) {
  return <Image src={src} alt={alt} unoptimized={!src.startsWith(STORAGE)} {...rest} />;
}
