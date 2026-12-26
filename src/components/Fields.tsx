"use client";

/** One labelled box to type in, for the login screens. */
export function Field({ label, sub, className = "", ...input }: { label: string; sub?: string } & React.ComponentProps<"input">) {
  return (
    <label className={`block text-[17px] font-semibold ${className}`}>{label}
      <input className="input mt-1.5 !border-[#b9bcbe] !px-3.5 !text-[17px] font-medium" {...input} />
      {sub && <span className="mt-1.5 block text-[15px] font-normal text-muted">{sub}</span>}
    </label>
  );
}
export const EmailField = (p: Partial<React.ComponentProps<typeof Field>>) => <Field label="Email address" name="email" type="email" autoComplete="username" autoCapitalize="none" inputMode="email" required {...p} />;
export const PasswordField = (p: Partial<React.ComponentProps<typeof Field>>) => <Field label="Password" name="password" type="password" required {...p} />;
export const NewPassword = (p: Partial<React.ComponentProps<typeof Field>>) => <PasswordField autoComplete="new-password" minLength={10} sub="At least 10 characters" {...p} />;
export const Problem = ({ children }: { children?: string | null }) => (children ? <p role="alert" className="rounded-xl bg-sun-light px-3.5 py-2.5 leading-snug font-semibold">{children}</p> : null);
