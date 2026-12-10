import { AppShell } from '@/components/AppShell';
import { ExtratoClient } from '@/components/ExtratoClient';
import { exigirOperadorAtual } from '@/lib/supabase/auth';
import { listarExtratoGeral } from '@/lib/supabase/queries';

export const dynamic = 'force-dynamic';

export default async function ExtratoPage() {
  const operador = await exigirOperadorAtual();
  const { itens, truncado } = await listarExtratoGeral();

  return (
    <AppShell operadorNome={operador.nome}>
      <ExtratoClient
        itens={itens}
        truncado={truncado}
        referenciaIso={new Date().toISOString()}
      />
    </AppShell>
  );
}
