import type { Network } from '../chain/network.ts';

interface Props {
  value: string;
  network: Network;
}

/** A shortened contract or account address, linked to the explorer where there is one. */
export function Address({ value, network }: Props) {
  const kind = value.startsWith('C') ? 'contract' : 'account';
  return (
    <Reference
      value={value}
      href={network.explorerUrl && `${network.explorerUrl}/${kind}/${value}`}
    />
  );
}

/** A shortened transaction hash, linked to the explorer where there is one. */
export function Transaction({ value, network }: Props) {
  return (
    <Reference value={value} href={network.explorerUrl && `${network.explorerUrl}/tx/${value}`} />
  );
}

function Reference({ value, href }: { value: string; href: string | undefined }) {
  const short = `${value.slice(0, 5)}…${value.slice(-5)}`;
  if (!href) {
    return (
      <code className="reference" title={value}>
        {short}
      </code>
    );
  }
  return (
    <a className="reference" href={href} title={value} target="_blank" rel="noreferrer">
      {short}
    </a>
  );
}
