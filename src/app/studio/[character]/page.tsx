import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { HardRCamStudioClient } from '@/features/hardrcam/HardRCamStudioClient';
import {
  parseStudioCharacterId,
  STUDIO_CHARACTER_RIGS,
} from '@/features/hardrcam/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'HardRCam Character Booth',
  description: 'Live phone puppet camera booth for Hard R Toons.',
  robots: { index: false, follow: false },
};

export default async function StudioCharacterPage({
  params,
  searchParams,
}: {
  params: Promise<{ character: string }>;
  searchParams: Promise<{ room?: string }>;
}) {
  const { character } = await params;
  const { room } = await searchParams;

  const characterId = parseStudioCharacterId(character);
  if (!characterId || !STUDIO_CHARACTER_RIGS[characterId]) {
    notFound();
  }

  return (
    <HardRCamStudioClient
      characterId={characterId}
      initialRoomCode={room ? room.trim().toUpperCase() : null}
    />
  );
}
