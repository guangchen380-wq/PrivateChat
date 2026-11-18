import { Link } from 'react-router';

export function LandingPage() {
  return (
    <main className="mx-auto flex min-h-full max-w-xl flex-col justify-center gap-6 px-6 py-12">
      <h1 className="text-3xl font-semibold text-slate-900">PrivateChat</h1>
      <p className="text-base leading-relaxed text-slate-600">一对一私密咨询服务。</p>
      <Link
        to="/chat"
        className="inline-flex min-h-11 w-fit items-center rounded-lg bg-emerald-600 px-5 text-base font-medium text-white hover:bg-emerald-700"
      >
        进入聊天
      </Link>
    </main>
  );
}
