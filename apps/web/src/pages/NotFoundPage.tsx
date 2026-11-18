import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-full max-w-xl flex-col justify-center gap-4 px-6 py-12">
      <h1 className="text-2xl font-semibold text-slate-900">页面不存在</h1>
      <Link to="/" className="text-emerald-700 underline">
        返回首页
      </Link>
    </main>
  );
}
