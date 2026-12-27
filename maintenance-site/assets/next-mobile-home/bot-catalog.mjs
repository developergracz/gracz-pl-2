// Shared character roster, identical across the three training games.
export const BOT_GROUPS = /** @type {const} */ ([
  { level: 'Normalny', prefix: 'N', names: ['Mila', 'Bruno', 'Nela', 'Leon', 'Olek'] },
  { level: 'Trudny', prefix: 'T', names: ['Kaja', 'Adam', 'Iga', 'Tomek', 'Kuba'] },
  { level: 'Ekspert', prefix: 'E', names: ['Sara', 'Marek', 'Ewa', 'Piotr', 'Zosia'] },
  { level: 'Arcymistrz', prefix: 'A', names: ['Wiktor', 'Helena', 'Ignacy', 'Laura', 'Kamil'] },
]);
const levels = /** @type {const} */ ({
  N: { chess: 'beginner', gomoku: 'Początkujący' },
  T: { chess: 'normal', gomoku: 'Średni' },
  E: { chess: 'hard', gomoku: 'Ekspert' },
  A: { chess: 'master', gomoku: 'Arcymistrz' },
});
export const BOTS = BOT_GROUPS.flatMap((group) =>
  group.names.map((name, index) => {
    const id = group.prefix + (index + 1);
    return {
      id,
      name,
      level: group.level,
      ...levels[group.prefix],
      img: id === 'N1' ? 'checkers-bot-mila-n1.webp' : 'checkers-bots/' + id + '.webp',
    };
  }),
);
/** @param {string | null} id */
export function findBot(id) {
  return BOTS.find((bot) => bot.id === id);
}
