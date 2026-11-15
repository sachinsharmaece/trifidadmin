import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { callFunnelAction, type FunnelRowAction } from '../../api/funnel';
import { ApiError } from '../../api/errors';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { FileUpload } from '../../components/FileUpload';
import { useFormOptions } from '../../lib/useFormOptions';
import { useSwitches } from '../../lib/useSwitches';
import {
  handlingFor,
  initialValues,
  missingField,
  NEEDS_FORM_OPTIONS,
  type FormField,
  type FormValues,
  type InlineForm,
} from './actionForms';
import type { PopupModel } from './popupModel';

// 16 px text and a 44 px minimum height: nothing zooms on a phone and every field is easy to hit.
const FIELD =
  'block w-full min-w-0 min-h-11 rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-brand-500 focus:outline focus:outline-2 focus:outline-brand-500/30';
const TAP = 'min-h-11';
const LINK_BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-md border border-brand-500 bg-white px-4 py-2 text-sm font-medium text-brand-600 hover:bg-brand-50';

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: FormField;
  value: string | boolean;
  onChange: (value: string | boolean) => void;
}) {
  const id = useId();
  if (field.kind === 'file') {
    return (
      <FileUpload
        label={field.label}
        purpose={field.purpose ?? 'general'}
        value={String(value)}
        onChange={onChange}
        required={field.required}
        hint={field.hint}
      />
    );
  }
  if (field.kind === 'checkbox') {
    return (
      <label htmlFor={id} className="flex min-h-11 items-center gap-3 text-base text-slate-800">
        <input
          id={id}
          type="checkbox"
          className="h-6 w-6 shrink-0"
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="min-w-0 break-words">{field.label}</span>
      </label>
    );
  }
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {field.label}
        {field.required && <span className="text-danger-500"> *</span>}
      </label>
      {field.kind === 'textarea' ? (
        <textarea
          id={id}
          className={`${FIELD} min-h-24`}
          value={String(value)}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : field.kind === 'select' ? (
        <select
          id={id}
          className={FIELD}
          value={String(value)}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">Choose…</option>
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className={FIELD}
          type={field.kind === 'rupees' || field.kind === 'number' ? 'number' : field.kind}
          inputMode={field.kind === 'rupees' || field.kind === 'number' ? 'decimal' : undefined}
          step={field.kind === 'rupees' ? '0.01' : undefined}
          value={String(value)}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {field.hint && <p className="mt-1 text-sm text-slate-500">{field.hint}</p>}
    </div>
  );
}

function InlineActionForm({
  action,
  form,
  model,
  onCancel,
  onActed,
}: {
  action: FunnelRowAction;
  form: InlineForm;
  model: PopupModel;
  onCancel: () => void;
  onActed: (action: FunnelRowAction) => Promise<void>;
}) {
  const { callApi } = useAuth();
  const [values, setValues] = useState<FormValues>(() => initialValues(form, model.ctx));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (submitting || !action.call) return; // a second tap while the first is in flight does nothing
    const missing = missingField(form, values);
    if (missing) {
      setError(missing);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const call = action.call;
      const body = form.build(values, model.ctx);
      await callApi((token) => callFunnelAction(token, call, body));
      await onActed(action);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Something went wrong. Please try again.',
      );
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="mt-2 flex min-w-0 flex-col gap-3 rounded-md border border-slate-200 bg-white p-3"
      aria-label={action.label}
    >
      {form.fields.map((field) => (
        <FieldInput
          key={field.name}
          field={field}
          value={values[field.name] ?? ''}
          onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))}
        />
      ))}
      {error && (
        <p role="alert" className="text-sm break-words text-danger-600">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant={form.danger ? 'danger' : 'primary'}
          className={TAP}
          loading={submitting}
        >
          {form.submitLabel}
        </Button>
        <Button variant="ghost" className={TAP} onClick={onCancel} disabled={submitting}>
          Back
        </Button>
      </div>
    </form>
  );
}

/**
 * The actions under a row. The SERVER says, per action, whether the caller may press it
 * (`live`), is waiting on another desk (`disabled`, with the reason) or has no endpoint to call
 * (`unavailable`). A live action opens its small form right here, or — for the long forms that
 * already live on a desk screen — links to that screen.
 */
export function ActionPanel({
  model,
  onActed,
}: {
  model: PopupModel;
  onActed: (action: FunnelRowAction) => Promise<void>;
}) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const switches = useSwitches();
  const files = { available: switches.fileStorage, required: switches.requireDocumentFiles };
  // The bank list and the drop-out reasons are read only when a live action that uses them is here.
  const form = useFormOptions(
    model.actions.some((a) => a.state === 'live' && NEEDS_FORM_OPTIONS.has(a.key)),
  );
  if (model.actions.length === 0) {
    return <p className="text-sm text-slate-500">Nothing to press at this stage.</p>;
  }
  return (
    <ul className="flex min-w-0 flex-col gap-3">
      {model.actions.map((action) => {
        const handling = handlingFor(action, { kind: model.ctx.kind }, form.options, files);
        // Its form is drawn from the options: hold the button for the moment they take to arrive.
        const waitingForOptions = NEEDS_FORM_OPTIONS.has(action.key) && form.status === 'loading';
        if (action.state === 'live' && handling?.type === 'desk') {
          return (
            <li key={action.key} className="min-w-0">
              <p className="mb-1 text-sm font-medium break-words text-slate-800">{action.label}</p>
              <Link to={handling.to(model.ctx)} className={LINK_BUTTON}>
                {handling.label}
              </Link>
            </li>
          );
        }
        if (action.state === 'live' && handling?.type === 'form') {
          const open = activeKey === action.key;
          return (
            <li key={action.key} className="min-w-0">
              <Button
                variant={handling.danger ? 'danger' : 'primary'}
                className={`${TAP} w-full sm:w-auto`}
                aria-expanded={open}
                disabled={waitingForOptions}
                onClick={() => setActiveKey(open ? null : action.key)}
              >
                {action.label}
              </Button>
              {open && (
                <InlineActionForm
                  action={action}
                  form={handling}
                  model={model}
                  onCancel={() => setActiveKey(null)}
                  onActed={onActed}
                />
              )}
            </li>
          );
        }
        // Not pressable here: say why, in words, where a phone can read it.
        return (
          <li key={action.key} className="min-w-0 rounded-md bg-slate-100 px-3 py-2">
            <p className="text-sm font-medium break-words text-slate-500">{action.label}</p>
            <p className="text-sm break-words text-slate-500">
              {action.state === 'live'
                ? 'This cannot be done from here yet.'
                : (action.reason ?? 'Not available.')}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
