// Hooki pnpm (D-99). better-auth deklaruje vitest jako opcjonalną zależność peer (dla swoich
// narzędzi testowych); pnpm dopasowuje ją do vitest z workspace, przez co produkcyjne drzewo API
// (pnpm deploy --prod) dostawało vitest z vite, sass, rolldown i jsdom (ok. 150 MB w obrazie).
// API nie używa tych narzędzi better-auth: usuwamy tylko tę deklarację.
module.exports = {
  hooks: {
    readPackage(pkg) {
      if (pkg.name === 'better-auth') {
        if (pkg.peerDependencies) delete pkg.peerDependencies.vitest;
        if (pkg.peerDependenciesMeta) delete pkg.peerDependenciesMeta.vitest;
      }
      return pkg;
    },
  },
};
