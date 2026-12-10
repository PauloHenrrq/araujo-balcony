import { AppShell } from '@/components/AppShell';
import { NovoClienteClient } from '@/components/NovoClienteClient';
import { exigirOperadorAtual } from '@/lib/supabase/auth';

export const dynamic = 'force-dynamic';

export default async function NovoClientePage() {
  const operador = await exigirOperadorAtual();

  return (
    <AppShell operadorNome={operador.nome}>
      <NovoClienteClient />
    </AppShell>
  );
}
