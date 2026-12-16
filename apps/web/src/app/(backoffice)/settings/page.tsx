import type { Metadata } from 'next';
import { OrganizationSettingsView } from '@/components/settings/organization-settings-view';

export const metadata: Metadata = {
  title: 'Configuraciones del Establecimiento — Centro Gas Express Sutiaba',
};

export default function SettingsPage() {
  return <OrganizationSettingsView />;
}