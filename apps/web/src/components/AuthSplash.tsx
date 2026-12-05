/** 校验会话或跳转聊天时全屏提示，避免闪出注册/登录入口。 */
export function AuthSplash({
  message = '正在进入聊天，请稍候…',
}: {
  message?: string;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-base font-medium text-slate-800">{message}</p>
      <p className="text-sm leading-relaxed text-slate-500">
        已保存过登录状态时会自动进入，<strong>请勿重复点注册或登录</strong>。
      </p>
    </main>
  );
}