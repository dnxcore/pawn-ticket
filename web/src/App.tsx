import { useEffect, useState } from 'react';
import { ComparePage } from './compare/ComparePage.tsx';
import { DeskPage } from './desk/DeskPage.tsx';
import { deployment } from './session.ts';
import { Address } from './ui/Address.tsx';

export function App() {
  const page = useHash();
  if (!deployment) return <NotDeployed />;
  const { network, pawnShop } = deployment;
  return (
    <>
      <header className="top">
        <a className="brand" href="#compare">
          <img src="./favicon.svg" alt="" width="30" height="30" />
          Pawn Ticket
        </a>
        <nav>
          <a href="#compare" aria-current={page === 'desk' ? undefined : 'page'}>
            Side by side
          </a>
          <a href="#desk" aria-current={page === 'desk' ? 'page' : undefined}>
            Pawn desk
          </a>
        </nav>
      </header>
      <main>
        {page === 'desk' ? (
          <DeskPage deployment={deployment} />
        ) : (
          <ComparePage deployment={deployment} />
        )}
      </main>
      <footer>
        <p>
          Running on {network.name === 'testnet' ? 'Stellar testnet' : 'a local Stellar network'}.
          The tokens are made up and worth nothing. The contracts are unaudited.
        </p>
        <p>
          Pawn shop contract: <Address value={pawnShop} network={network} />
        </p>
      </footer>
    </>
  );
}

function useHash(): string {
  const read = () => location.hash.slice(1);
  const [hash, setHash] = useState(read);
  useEffect(() => {
    const update = () => setHash(read());
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return hash;
}

function NotDeployed() {
  return (
    <main className="empty">
      <h1>Nothing is deployed yet</h1>
      <p>
        Run <code>npm run demo:local</code> to start everything on your own machine.
      </p>
    </main>
  );
}
