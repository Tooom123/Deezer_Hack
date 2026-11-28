import { ArtistReportScreen } from "@/components/artist/ArtistReportScreen";

export default async function ArtistReportPage({
  params,
}: {
  params: Promise<{ trackId: string }>;
}) {
  const { trackId } = await params;
  return <ArtistReportScreen trackId={trackId} />;
}
