import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from './server';

export interface OperadorAutenticado {
  id: string;
  nome: string;
  email: string;
}

/**
 * Resolve o operador ativo uma única vez por requisição (React.cache),
 * evitando consultas duplicadas ao Supabase Auth e à tabela `operadores`.
 */
export const getOperadorAtual = cache(async (): Promise<OperadorAutenticado | null> => {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data: operador } = await supabase
    .from('operadores')
    .select('id, nome, ativo')
    .eq('id', user.id)
    .maybeSingle();

  if (!operador || !operador.ativo) {
    return null;
  }

  return {
    id: operador.id,
    nome: operador.nome,
    email: user.email ?? '',
  };
});

export async function exigirOperadorAtual(): Promise<OperadorAutenticado> {
  const operador = await getOperadorAtual();
  if (!operador) {
    redirect('/login');
  }
  return operador;
}

export const getTaxaCreditoAtual = cache(async (): Promise<number> => {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return 5;
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from('configuracoes_operacionais')
    .select('taxa_credito_pct')
    .eq('id', 1)
    .maybeSingle();

  return data?.taxa_credito_pct != null ? Number(data.taxa_credito_pct) : 5;
});
