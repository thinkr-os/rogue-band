import { useEffect, useState } from 'react';

/** A button that copies, and says so. */
export function Copy({ text, label, className = 'plain' }) {
  const [said, setSaid] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setSaid('Copied'); } catch { setSaid('Select it by hand'); }
    setTimeout(() => setSaid(''), 1800);
  };
  return <button type="button" className={className} onClick={copy} aria-live="polite">{said || label}</button>;
}

const SYSTEMS = [['windows', 'Windows', 'Get-FileHash "$HOME\\Downloads\\rogue-band.zip"', 'PowerShell'], ['mac', 'Mac', 'shasum -a 256 ~/Downloads/rogue-band.zip', 'Terminal']];

/** The fingerprint of the zip this page links to, and how to compare it. */
export function Checksum({ info }) {
  const [system, setSystem] = useState('windows');
  useEffect(() => { if (/mac/i.test(navigator.userAgentData?.platform || navigator.platform || '')) setSystem('mac'); }, []);
  const [, , command, where] = SYSTEMS.find(([id]) => id === system);
  return (
    <div className="check" id="check">
      <p><b>SHA-256</b> <Copy text={info.sha256} label="Copy" /></p>
      <code className="hash">{info.sha256}</code>
      <details>
        <summary>How to check it</summary>
        <p className="systems" role="group" aria-label="Your computer">{SYSTEMS.map(([id, name]) => <button type="button" key={id} className="plain" aria-pressed={system === id} onClick={() => setSystem(id)}>{name}</button>)}</p>
        <p>Run this in {where}. If it shows the same characters, you have the file we made.</p>
        <p><code>{command}</code> <Copy text={command} label="Copy" /></p>
      </details>
    </div>
  );
}
