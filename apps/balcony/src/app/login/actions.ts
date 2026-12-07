'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Informe um e-mail válido.')
    .max(254, 'E-mail excede o limite permitido.'),
  password: z
    .string()
    .min(6, 'A senha deve ter pelo menos 6 caracteres.')
    .max(128, 'A senha excede o limite permitido.'),
});

export interface LoginState {
  error?: string;
  email?: string;
}

export async function loginAction(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const emailBruto = String(formData.get('email') ?? '').trim();
  const parsed = loginSchema.safeParse({
    email: emailBruto,
    password: String(formData.get('password') ?? ''),
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Credenciais inválidas.',
      email: emailBruto,
    };
  }

  let supabase;
  try {
    supabase = await createClient();
  } catch (err) {
    console.error('[Balcony Auth] Falha de inicialização do cliente de autenticação:', err);
    return {
      error: 'Serviço temporariamente indisponível. Tente novamente em instantes.',
      email: parsed.data.email,
    };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return {
      error: 'E-mail ou senha inválidos.',
      email: parsed.data.email,
    };
  }

  const { data: operador } = await supabase
    .from('operadores')
    .select('id, ativo')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!operador || !operador.ativo) {
    await supabase.auth.signOut();
    return {
      error: 'Esta conta não tem permissão para operar o Balcony.',
      email: parsed.data.email,
    };
  }

  redirect('/');
}

export async function logoutAction() {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch (err) {
    console.error('[Balcony Auth] Falha ao encerrar sessão:', err);
  }
  redirect('/login');
}
