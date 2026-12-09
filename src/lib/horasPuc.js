// Total de horas lecionadas na PUC Minas, para a página "sobre" (funções
// puras, sem React, fáceis de testar).
//
// Os semestres anteriores a 2026/2 entram como um número fechado. A partir
// de 2026/2, cada semestre de SEMESTRES_CONTADOS é somado dia a dia, com a
// grade dele no comando "cal" (AULAS_POR_SEMESTRE em data/horarioData.js),
// até o minuto de agora: a aula em andamento conta só a parte já dada. Um
// semestre que acabou fica com o total cheio; um que não começou conta 0.
//
// O que conta:
//   aulas das disciplinas, 1h40 cada, menos as que caem em feriado ou
//   recesso (calendário da PUC em data/feriados.js);
//   oficinas de Spring Boot (2h), DevLabs (2h) e DIW para CC (1h40) por
//   semana, em todas as semanas do semestre.
// O que não conta: orientação de TCC (sem orientandos em 2026/2), reuniões
// da AES e aulões de AEDS I.
//
// Para um semestre novo: acrescente a grade dele em horarioData.js e uma
// linha em SEMESTRES_CONTADOS (nada precisa ser apagado).

import { AULAS_POR_SEMESTRE } from "../data/horarioData";
import { diaEspecialEm, SEMESTRES } from "../data/feriados";
import { agoraEmBH, chaveDoSemestre, isoDoDia, minutosDe } from "./horario";

const DIA_MS = 24 * 60 * 60 * 1000;
const h = (horas, minutos = 0) => horas * 60 + minutos;
const msDe = (iso) => Date.parse(`${iso}T00:00:00Z`);

// Semestres encerrados (aulas sem feriados + orientação de TCC + oficinas):
//   2024/1  358h20
//   2024/2  333h20  (253h20 de aulas + 80h de oficinas)
//   2025/1  481h40  (321h40 + 80h de TCC + 80h de oficinas)
//   2025/2  493h20  (373h20 + 40h de TCC + 80h de oficinas)
//   2026/1  496h40  (416h40 + 80h de oficinas)
export const MINUTOS_ENCERRADOS =
  h(358, 20) + h(333, 20) + h(481, 40) + h(493, 20) + h(496, 40); // 2163h20

// Semestres somados dia a dia. As aulas contam de "inicio" a "fim"; as
// oficinas contam só nas "semanas" semanas a partir de "inicio" (20 por
// semestre, uma oficina de cada por semana). "chave" é a mesma de
// AULAS_POR_SEMESTRE; o término mostrado na página vem do calendário da PUC.
//   2026/2: aulas de 3/8 a 22/12 (término no calendário); oficinas nas
//           20 semanas de 3/8 a 20/12
//   2027/1: aulas de 11/2 a 14/7, o semestre letivo inteiro do calendário;
//           oficinas nas 20 semanas de 11/2 a 1º/7
export const SEMESTRES_CONTADOS = [
  { chave: "2026/2", inicio: "2026-08-03", fim: "2026-12-22", semanas: 20 },
  { chave: "2027/1", inicio: "2027-02-11", fim: "2027-07-14", semanas: 20 },
];

// Fora da conta
const IGNORADAS = new Set(["tcc2", "aes", "aeds1"]);

// Oficinas: quanto vale cada uma por semana. Não seguem o calendário de
// feriados: contam toda semana, mas só nas "semanas" do semestre.
const OFICINAS = { spring: h(2), devlabs: h(2), oficina_diw: h(1, 40) };

const itensDe = (aulas = []) =>
  aulas
    .filter((aula) => !IGNORADAS.has(aula.disciplina))
    .map((aula) => {
      const inicio = minutosDe(aula.inicio);
      const fim = minutosDe(aula.fim);
      const oficina = aula.disciplina in OFICINAS;
      return { dia: aula.dia, inicio, fim, oficina, vale: oficina ? OFICINAS[aula.disciplina] : fim - inicio };
    });

const SEMESTRES_DA_CONTA = SEMESTRES_CONTADOS.map((s) => {
  const calendario = SEMESTRES.find((c) => chaveDoSemestre(c) === s.chave);
  return {
    ...s,
    inicioMs: msDe(s.inicio),
    fimMs: msDe(s.fim),
    // Último dia em que as oficinas contam (fim da última das "semanas")
    fimOficinasMs: Math.min(msDe(s.inicio) + (s.semanas * 7 - 1) * DIA_MS, msDe(s.fim)),
    ultimoDia: calendario?.fim ?? s.fim,
    itens: itensDe(AULAS_POR_SEMESTRE[s.chave]),
  };
});

// Minutos dados numa data até "ateMinuto" do dia (1440 = o dia inteiro)
// ("comOficinas" = falso depois das semanas de oficina do semestre)
function minutosNaData(itens, diaMs, ateMinuto, comOficinas) {
  const diaSemana = new Date(diaMs).getUTCDay();
  const feriado = Boolean(diaEspecialEm(isoDoDia(diaMs)));
  return itens.reduce((total, item) => {
    if (item.dia !== diaSemana) return total;
    if (item.oficina ? !comOficinas : feriado) return total;
    const feito = Math.min(Math.max((ateMinuto - item.inicio) / (item.fim - item.inicio), 0), 1);
    return total + item.vale * feito;
  }, 0);
}

// Minutos de um semestre dados até "agora" (agoraEmBH)
function minutosDoSemestre({ inicioMs, fimMs, fimOficinasMs, itens }, agora) {
  let total = 0;
  for (let diaMs = inicioMs; diaMs <= Math.min(agora.diaMs, fimMs); diaMs += DIA_MS) {
    const ateMinuto = diaMs < agora.diaMs ? 1440 : agora.minutos;
    total += minutosNaData(itens, diaMs, ateMinuto, diaMs <= fimOficinasMs);
  }
  return total;
}

// Total lecionado na PUC até agora, em minutos
export const minutosLecionados = (agora = agoraEmBH()) =>
  MINUTOS_ENCERRADOS +
  Math.floor(SEMESTRES_DA_CONTA.reduce((total, s) => total + minutosDoSemestre(s, agora), 0));

// Total quando o semestre de agora acabar: { minutos, ultimoDia }. Vale o
// primeiro semestre contado cujo término ainda não passou (nas férias, o
// próximo); depois do último, o último.
export function totalAteFimDoSemestre(agora = agoraEmBH()) {
  const hoje = isoDoDia(agora.diaMs);
  const semestre =
    SEMESTRES_DA_CONTA.find((s) => s.ultimoDia >= hoje) ?? SEMESTRES_DA_CONTA.at(-1);
  return {
    ultimoDia: semestre.ultimoDia,
    minutos: minutosLecionados({ diaMs: msDe(semestre.ultimoDia), minutos: 1440 }),
  };
}

// 162700 → "2.711h40min" (pt-BR) ou "2,711h40min" (en)
export function formatarTotal(minutos, idioma = "pt-BR") {
  const horas = new Intl.NumberFormat(idioma).format(Math.floor(minutos / 60));
  return `${horas}h${String(minutos % 60).padStart(2, "0")}min`;
}
