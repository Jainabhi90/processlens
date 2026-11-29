import { AuthView } from '@/components/auth/AuthView';
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  return <AuthView initialMode={mode === 'update' ? 'update' : 'signin'} />;
}
