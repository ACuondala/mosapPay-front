import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './types';

// O Supabase é opcional: a autenticação e os dados migrados usam a API
// Laravel. Sem estas variáveis a app arranca na mesma e os módulos que ainda
// usam o Supabase recebem um erro em cada pedido, em vez de a app falhar ao
// importar este ficheiro.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

const NOT_CONFIGURED = {
  message: 'Supabase não configurado (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY).',
  code: 'SUPABASE_NOT_CONFIGURED',
};

/**
 * Substituto sem ligação: qualquer cadeia de chamadas (`from().select().eq()`,
 * `auth.getSession()`, `channel().on().subscribe()`, ...) é aceite e, quando
 * aguardada, resolve como o Supabase resolve um pedido falhado.
 */
function createUnconfiguredClient(): SupabaseClient<Database> {
  const result = { data: null, error: NOT_CONFIGURED, count: null, status: 0, statusText: '' };

  const handler: ProxyHandler<() => void> = {
    get(_target, prop) {
      if (prop === 'then') {
        return (resolve: (value: typeof result) => unknown) => resolve(result);
      }
      return chain;
    },
    apply() {
      return chain;
    },
  };
  const chain: unknown = new Proxy(() => {}, handler);

  return chain as SupabaseClient<Database>;
}

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";
export const supabase: SupabaseClient<Database> = isSupabaseConfigured
  ? createClient<Database>(SUPABASE_URL!, SUPABASE_PUBLISHABLE_KEY!, {
      auth: {
        storage: localStorage,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : createUnconfiguredClient();

if (!isSupabaseConfigured && import.meta.env.DEV) {
  console.info(NOT_CONFIGURED.message);
}
