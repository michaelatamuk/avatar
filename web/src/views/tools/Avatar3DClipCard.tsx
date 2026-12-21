import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { avatar3dInfo, type Avatar3DInfo } from '../../api/avatar3d';

const FALLBACK_RIGGED_NOTE =
  'Rigged 3D avatar animation needs local avatar-3d worker (PIFuHD/ECON/TeCH/SMPL-X); no fake rig or animated avatar clip is produced.';
const FALLBACK_VIEWER_NOTE =
  'Viewer/export: static GLB download and source-portrait preview only; a live rigged 3D viewer and animated 3D avatar clips need a local avatar-3d worker.';

export function Avatar3DClipCard({ compact = false }: { compact?: boolean }) {
  const [info, setInfo] = useState<Avatar3DInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    avatar3dInfo()
      .then((data) => {
        if (!cancelled) setInfo(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const riggedAvailable = Boolean(info?.rigged_avatar_available);
  const riggedNote = info?.rigged_note ?? FALLBACK_RIGGED_NOTE;
  const viewerNote = info?.viewer_note ?? FALLBACK_VIEWER_NOTE;

  return (
    <section
      className={`creator-card avatar3d-clip-card${compact ? ' is-compact' : ''}`}
      aria-label="3D avatar clip"
    >
      <p className="eyebrow">Wave 3 - 3D avatar clip</p>
      <h3>3D avatar clip</h3>
      <p className="field-hint" role="status">
        <span className="imagine-badge">
          {riggedAvailable ? 'Rigged adapter not configured' : 'Needs local avatar-3d worker'}
        </span>{' '}
        {riggedNote} {viewerNote}
      </p>
      {info?.note && <p className="creator-note">{info.note}</p>}
      <div className="creator-actions">
        <button
          type="button"
          className="primary-button"
          disabled
          title={
            riggedAvailable
              ? 'A local avatar-3d worker is advertised, but rigged clip animation is not configured in this worker.'
              : 'Install a local avatar-3d worker (rigged 3D avatar engine) to animate 3D avatar clips.'
          }
        >
          {riggedAvailable
            ? 'Generate 3D avatar clip (rigged adapter not configured)'
            : 'Generate 3D avatar clip (needs local avatar-3d worker)'}
        </button>
        <Link className="text-button" to="/tools#tool-avatar-3d">
          Open Avatar 3D tool
        </Link>
      </div>
      <p className="creator-note">
        Static GLB avatar models can be made with the local TripoSR sculpt worker in the Avatar 3D
        tool; animated 3D avatar clips stay disabled until a local rigged-avatar worker exists.
      </p>
    </section>
  );
}
