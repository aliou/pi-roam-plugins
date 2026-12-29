import { useEffect, useState } from "react";
export function PlateDownload({
  stl,
  name,
}: {
  stl: Uint8Array;
  name: string;
}) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const link = URL.createObjectURL(
      new Blob([new Uint8Array(stl)], { type: "model/stl" }),
    );
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [stl]);
  return (
    <a download={name} href={url}>
      Download STL
    </a>
  );
}
