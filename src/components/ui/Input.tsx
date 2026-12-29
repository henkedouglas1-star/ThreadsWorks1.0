import React from "react";

export const FieldLabel: React.FC<React.LabelHTMLAttributes<HTMLLabelElement>> = ({
  className = "",
  children,
  ...rest
}) => (
  <label
    className={`block text-xs font-semibold text-text-secondary mb-1.5 ${className}`}
    {...rest}
  >
    {children}
  </label>
);

export const FieldError: React.FC<{ message?: string | null }> = ({ message }) => {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1.5 text-xs font-medium text-status-danger-text">
      {message}
    </p>
  );
};

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function Input({ className = "", ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={`w-full min-h-[44px] rounded-[11px] border border-border-primary bg-bg-input px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:border-indigo-500 ${className}`}
      {...rest}
    />
  );
});

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className = "", ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      className={`w-full rounded-[12px] border border-border-primary bg-bg-input px-3.5 py-3 text-sm leading-relaxed text-text-primary placeholder:text-text-muted transition-colors focus:border-indigo-500 ${className}`}
      {...rest}
    />
  );
});
