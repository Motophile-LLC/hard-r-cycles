import type { Metadata } from 'next';
import { HardRCamLobbyClient } from '@/features/hardrcam/HardRCamLobbyClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'HardRCam Studio',
  description:
    'Private multi-phone puppet studio for Hard R Toons cast recording and social clips.',
  robots: { index: false, follow: false },
};

export default function StudioLobbyPage() {
  return <HardRCamLobbyClient />;
}
