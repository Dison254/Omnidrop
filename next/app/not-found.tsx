import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="role-wrap">
      <div className="role-box">
        <div className="card" style={{ padding: 28 }}>
          <h2 style={{ marginTop: 0 }}>Page not found</h2>
          <p className="muted">That page doesn&apos;t exist in this demo.</p>
          <Link className="btn" href="/">Back to start</Link>
        </div>
      </div>
    </div>
  );
}
