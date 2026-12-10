const TZ = 'America/Sao_Paulo';

const FMT_DATA_HORA_BR = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: TZ,
});

const FMT_HORA_BR = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: TZ,
});

const FMT_DIA_CA = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: TZ,
});

const FMT_MES_TITULO = new Intl.DateTimeFormat('pt-BR', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

const FMT_DIA_TITULO = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  timeZone: 'UTC',
});

export function formatarDataHoraBR(data: Date | string = new Date()): string {
  const dt = typeof data === 'string' ? new Date(data) : data;
  return FMT_DATA_HORA_BR.format(dt);
}

export function formatarHoraBR(iso: string): string {
  return FMT_HORA_BR.format(new Date(iso));
}

export function obterChaveDiaBR(iso: string): string {
  return FMT_DIA_CA.format(new Date(iso));
}

export function formatarTituloMesBR(mesKey: string): string {
  const [ano, mes] = mesKey.split('-').map(Number);
  const data = new Date(Date.UTC(ano, (mes || 1) - 1, 15, 12, 0, 0));
  return FMT_MES_TITULO.format(data).replace(' de ', '/');
}

export function formatarCabecalhoDiaBR(
  diaKey: string,
  hojeKey: string,
  ontemKey: string,
): string {
  if (diaKey === hojeKey) return 'Hoje';
  if (diaKey === ontemKey) return 'Ontem';
  const [ano, mes, dia] = diaKey.split('-').map(Number);
  const data = new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1, 12, 0, 0));
  return FMT_DIA_TITULO.format(data);
}
