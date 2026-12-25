"use client";

import { startTransition, useActionState, type FormEvent } from "react";

/**
 * A server action form that keeps what was typed when the action refuses it.
 *
 * React clears a form once its `action` has run, refused or not, which here would throw
 * away chosen files over one mistyped digit. Submitting by hand avoids that; `action` stays
 * on the form so it still works before the page's script has loaded. A successful save
 * returns a new `version`: key the fields on it and they start afresh.
 */
export function useKeptForm<State extends { version?: number }>(
  action: (state: State, formData: FormData) => Promise<State>,
) {
  const [state, formAction, pending] = useActionState(
    action as (state: Awaited<State>, formData: FormData) => Promise<State>,
    {} as Awaited<State>,
  );
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  };
  return { state, pending, version: state.version ?? 0, form: { action: formAction, onSubmit, noValidate: true } };
}
