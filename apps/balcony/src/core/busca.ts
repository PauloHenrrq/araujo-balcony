/**
 * Normaliza texto para busca: minúsculas, sem acentos e espaços colapsados.
 */
export function normalizarTextoBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Distância de Damerau-Levenshtein (considera trocas de letras adjacentes como custo 1).
 * Ex.: "enledian" vs "eneldina" possui distância 2 (2 trocas adjacentes).
 */
export function distanciaDamerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + custo,
      );

      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + custo);
      }

      dp[i][j] = val;
    }
  }

  return dp[m][n];
}

function pontuarCampo(termoNorm: string, campoNorm: string): number {
  if (!campoNorm || !termoNorm) return 0;
  if (campoNorm === termoNorm) return 1000;
  if (campoNorm.startsWith(termoNorm)) return 850;
  if (campoNorm.includes(termoNorm)) return 700;

  const palavrasCampo = campoNorm.split(' ');
  const palavrasTermo = termoNorm.split(' ');
  let melhorScore = 0;

  for (const pTermo of palavrasTermo) {
    if (pTermo.length < 2) continue;

    // Compara contra o campo inteiro e contra cada palavra individual do nome/apelido
    const candidatos = [campoNorm, ...palavrasCampo];
    for (const cand of candidatos) {
      if (cand.startsWith(pTermo)) {
        melhorScore = Math.max(melhorScore, 600);
        continue;
      }

      const maxLen = Math.max(pTermo.length, cand.length);
      const dist = distanciaDamerauLevenshtein(pTermo, cand);
      const similaridade = 1 - dist / maxLen;

      // Tolera erros de digitação e inversões (ex.: Enledian -> Eneldina = 0.75)
      if (similaridade >= 0.55 || (pTermo.length >= 4 && dist <= 2)) {
        melhorScore = Math.max(melhorScore, Math.round(similaridade * 500));
      }
    }
  }

  return melhorScore;
}

/**
 * Retorna pontuação de relevância (> 0 se houver match exato, parcial ou aproximado).
 */
export function pontuarBuscaCliente(
  termo: string,
  apelidoBalcao: string,
  nomeReal?: string | null,
): number {
  const termoNorm = normalizarTextoBusca(termo);
  if (!termoNorm) return 1;

  const scoreApelido = pontuarCampo(termoNorm, normalizarTextoBusca(apelidoBalcao));
  const scoreNome = nomeReal
    ? pontuarCampo(termoNorm, normalizarTextoBusca(nomeReal)) * 0.9
    : 0;

  return Math.max(scoreApelido, scoreNome);
}
