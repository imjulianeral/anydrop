"use client";
// beui.dev/components/agents/prompt-input

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type {
  ComponentProps,
  FormEvent,
  KeyboardEvent,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";

import { ClipResizeFrame } from "#/components/agents/clip-resize-frame.tsx";
import { Button } from "#/components/motion/button/index.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "#/components/motion/dropdown-menu.tsx";
import {
  MENU_ITEM_CLASS,
  MenuItemHighlight,
} from "#/components/motion/menu/menu-item-highlight.tsx";
import { Tooltip } from "#/components/motion/tooltip.tsx";
import {
  ArrowUp,
  ChevronDown,
  Plus,
  Square,
} from "#/components/rune-icons.tsx";
import { EASE_OUT, SPRING_LAYOUT, SPRING_SWAP } from "#/lib/ease.ts";
import { useRowCursor } from "#/lib/hooks/use-row-cursor.ts";
import { useMessages } from "#/lib/i18n.tsx";
import { cn } from "#/lib/utils.ts";

/** One identity for the default, so the filtered list stays stable. */
const NO_COMMANDS: PromptCommand[] = [];

// The slash list rises in and drops away faster; rows fade in and out as the
// filter changes, and the rest slide into place.
const LIST_IN = { duration: 0.18, ease: EASE_OUT } as const;
const LIST_OUT = { duration: 0.12, ease: EASE_OUT } as const;
const ROW_OUT = { duration: 0.1, ease: EASE_OUT } as const;
const ROW_MOVE = {
  layout: SPRING_LAYOUT,
  opacity: { duration: 0.16, ease: EASE_OUT },
} as const;

/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const promptInputMessages = {
  placeholder: "Ask the agent to do something…",
  label: "Prompt",
  addToPrompt: "Add to prompt",
  chooseModel: "Choose model",
  send: "Send prompt",
  stop: "Stop generating",
  commands: "Commands",
};

export type PromptInputMessages = typeof promptInputMessages;

export interface PromptModel {
  /** Unique key, passed to `onModelChange` and `onSubmit`. */
  value: string;
  /** Name shown in the model menu and on its trigger when selected. */
  label: ReactNode;
  /** Icon before the label in the menu and on the trigger. */
  icon?: ReactNode;
  /** Stops the model from being picked. */
  disabled?: boolean;
}

export interface PromptAction {
  /** Unique key, passed to `onAction` when the item is chosen. */
  value: string;
  /** Item text in the add menu. */
  label: ReactNode;
  /** Muted line under the label. */
  description?: ReactNode;
  /** Icon before the label. */
  icon?: ReactNode;
  /** Stops the item from being chosen. */
  disabled?: boolean;
}

export interface PromptCommand {
  /** What follows the slash: typing `/value` finds it, and picking it writes `/value ` into the prompt. */
  value: string;
  /** Name shown in the command list. Also matched while typing. */
  label: string;
  /** Muted line beside the label. */
  description?: ReactNode;
  /** Icon before the label. */
  icon?: ReactNode;
}

export interface PromptInputProps extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "defaultValue" | "onChange" | "onSubmit" | "children"
> {
  /** The prompt text, for controlled use. */
  value?: string;
  /** The initial prompt text when uncontrolled. Default: "" */
  defaultValue?: string;
  /** Called with the new text on every edit. */
  onValueChange?: (value: string) => void;
  /** Models listed in the model menu. Hidden when empty. */
  models?: PromptModel[];
  /** The selected model's value, for controlled use. */
  model?: string;
  /** The initial model when uncontrolled. Default: the first model */
  defaultModel?: string;
  /** Called with the model's value when a model is picked. */
  onModelChange?: (model: string) => void;
  /** Items in the add menu next to the input. Hidden when empty. */
  actions?: PromptAction[];
  /** Called with the action's value when an add menu item is chosen. */
  onAction?: (action: string) => void;
  /** Slash commands. Typing `/` at the start of a word lists them above the input. Hidden when empty. */
  commands?: PromptCommand[];
  /** Called with the command's value when a slash command is picked. */
  onCommand?: (command: string) => void;
  /** Called with the trimmed prompt and selected model on Enter or the send button. */
  onSubmit?: (value: string, model?: string) => void | Promise<void>;
  /** Swaps send for a stop button and blocks new prompts. Default: false */
  loading?: boolean;
  /** Called when the stop button is pressed while loading. */
  onStop?: () => void;
  /** Height of the empty input, in text rows. Default: 2 */
  minRows?: number;
  /** Rows the input grows to before it scrolls. Default: 8 */
  maxRows?: number;
  /** Extra controls placed between the add menu and the model menu. */
  leadingAction?: ReactNode;
  /** Override any built-in string. */
  labels?: Partial<PromptInputMessages>;
  /** Classes merged onto the form element. */
  className?: string;
}

const NO_MODELS: PromptModel[] = [];
const NO_ACTIONS: PromptAction[] = [];

export function PromptInput({
  value,
  defaultValue = "",
  onValueChange,
  models = NO_MODELS,
  model,
  defaultModel,
  onModelChange,
  actions = NO_ACTIONS,
  onAction,
  commands = NO_COMMANDS,
  onCommand,
  onSubmit,
  loading = false,
  onStop,
  minRows = 2,
  maxRows = 8,
  leadingAction,
  labels,
  className,
  disabled,
  placeholder,
  "aria-label": ariaLabel,
  onKeyDown,
  ...textareaProps
}: PromptInputProps) {
  const t = useMessages("promptInput", promptInputMessages, labels);
  const reduce = Boolean(useReducedMotion());
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const measurementRef = useRef<HTMLDivElement>(null);
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [internalModel, setInternalModel] = useState(() =>
    initialModel(defaultModel, models)
  );
  const currentValue = value ?? internalValue;
  const currentModelValue = model ?? internalModel;
  const canSubmit = canSend(currentValue, disabled, loading);

  // Slash commands: the word before the caret, when it starts with `/`.
  const [caret, setCaret] = useState(currentValue.length);
  // Escape closes the list for the slash it was opened by, until another one.
  const [dismissedAt, setDismissedAt] = useState(-1);
  const baseId = useId();
  const { query, slashAt, matches } = slashMatches(
    commands,
    currentValue,
    caret
  );
  const slashOpen = matches.length > 0 && slashAt !== dismissedAt && !disabled;
  const commandRows = matches.map((command) => ({ id: command.value }));
  const { activeIndex, moveTo, moveActive } = useRowCursor(commandRows, query);
  const activeCommand = slashOpen ? matches[activeIndex] : undefined;
  const listId = `${baseId}-commands`;
  const optionId = (commandValue: string) =>
    `${baseId}-command-${commandValue}`;
  // Pointer moves glide the highlight; arrow keys jump it, a spring would
  // only trail behind fast arrowing.
  const [glide, setGlide] = useState(false);

  const pickCommand = (command: PromptCommand) => {
    const inserted = `/${command.value} `;
    const next =
      currentValue.slice(0, slashAt) + inserted + currentValue.slice(caret);
    const nextCaret = slashAt + inserted.length;
    setValue(next);
    setCaret(nextCaret);
    onCommand?.(command.value);
    requestAnimationFrame(() => {
      textareaRef.current?.focus({ preventScroll: true });
      textareaRef.current?.setSelectionRange(nextCaret, nextCaret);
    });
  };

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    const measurement = measurementRef.current;
    if (!textarea || !measurement || textarea.value !== currentValue) {
      return;
    }
    const resize = () => {
      const lineHeight = 24;
      const nextHeight = Math.min(
        Math.max(measurement.scrollHeight, minRows * lineHeight),
        maxRows * lineHeight
      );
      const height = `${nextHeight}px`;
      if (textarea.style.height !== height) {
        textarea.style.height = height;
      }
    };
    resize();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(resize);
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [currentValue, maxRows, minRows, textareaRef, measurementRef]);

  const setValue = (next: string) => {
    if (value === undefined) {
      setInternalValue(next);
    }
    onValueChange?.(next);
  };

  const setModel = (next: string) => {
    if (model === undefined) {
      setInternalModel(next);
    }
    onModelChange?.(next);
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const prompt = currentValue.trim();
    if (!prompt || disabled || loading) {
      return;
    }

    onSubmit?.(prompt, currentModelValue);
    if (value === undefined) {
      setInternalValue("");
    }
    textareaRef.current?.focus({ preventScroll: true });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    onKeyDown?.(event);
    if (
      slashOpen &&
      !event.defaultPrevented &&
      !event.nativeEvent.isComposing
    ) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setGlide(false);
        moveActive(event.key === "ArrowDown" ? 1 : -1);
        return;
      }
      if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
        event.preventDefault();
        if (activeCommand) {
          pickCommand(activeCommand);
        }
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setDismissedAt(slashAt);
        return;
      }
    }
    if (
      event.defaultPrevented ||
      event.key !== "Enter" ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    ) {
      return;
    }
    event.preventDefault();
    submit();
  };

  return (
    <form
      onSubmit={submit}
      className={cn(
        "border-border/80 bg-background has-focus-visible:border-ring has-focus-visible:ring-ring/50 relative w-full rounded-3xl border p-2 transition-[color,box-shadow] has-focus-visible:ring-3",
        { "opacity-60": Boolean(disabled) },
        className
      )}
    >
      <div
        ref={measurementRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute inset-x-2 top-0 px-2 text-sm leading-6 [overflow-wrap:break-word] whitespace-pre-wrap"
      >
        {`${currentValue}\u200B`}
      </div>

      {/* The list rises a few px out of the input as it fades in, and drops
          back faster. Focus stays in the input, which drives it with the arrow
          keys. As you filter, its top edge glides (the list is anchored at its
          bottom, above the input), leaving rows fade and the rest slide into
          place, instead of the edge and rows jumping. */}
      <AnimatePresence>
        {slashOpen ? (
          <CommandList listId={listId} label={t("commands")} reduce={reduce}>
            {matches.map((command, index) => {
              const active = index === activeIndex;
              return (
                <CommandOption
                  key={command.value}
                  command={command}
                  active={active}
                  id={optionId(command.value)}
                  highlightId={`${baseId}-command-highlight`}
                  glide={glide}
                  reduce={reduce}
                  onHover={() => {
                    setGlide(true);
                    moveTo(command.value);
                  }}
                  onPick={() => pickCommand(command)}
                />
              );
            })}
          </CommandList>
        ) : null}
      </AnimatePresence>
      <textarea
        ref={textareaRef}
        value={currentValue}
        disabled={disabled}
        {...promptNames(t, placeholder, ariaLabel)}
        rows={minRows}
        required
        {...textareaProps}
        {...commandAria({
          hasCommands: commands.length > 0,
          listId: slashOpen ? listId : undefined,
          activeId: activeCommand && optionId(activeCommand.value),
        })}
        onChange={(event) => {
          setValue(event.target.value);
          setCaret(event.target.selectionStart);
        }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
        onKeyDown={handleKeyDown}
        className="scrollbar-hide text-foreground placeholder:text-muted-foreground/55 block w-full resize-none overflow-y-auto bg-transparent px-2 pt-1.5 text-sm leading-6 outline-none"
      />

      <div className="mt-1 flex min-h-8 items-center gap-1">
        {actions.length ? (
          <PromptActionsMenu
            actions={actions}
            onAction={onAction}
            disabled={Boolean(disabled || loading)}
            reduce={reduce}
            t={t}
          />
        ) : null}
        {leadingAction}
        {models.length ? (
          <PromptModelMenu
            models={models}
            value={currentModelValue}
            onChange={setModel}
            disabled={Boolean(disabled || loading)}
            reduce={reduce}
            t={t}
          />
        ) : null}

        <PromptSendButton
          loading={loading}
          canSubmit={canSubmit}
          onStop={onStop}
          reduce={reduce}
          t={t}
        />
      </div>
    </form>
  );
}

/**
 * The plus that opens the add menu. Its own component so the tooltip around it
 * and the menu trigger inside both reach the button: the plus turns into a
 * cross while the menu is open.
 */
function AddButton({
  open,
  reduce,
  ...props
}: ComponentProps<typeof Button> & { open: boolean; reduce: boolean }) {
  return (
    <DropdownMenuTrigger disabled={props.disabled}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        {...props}
        className="data-[state=open]:bg-foreground/[0.06] data-[state=open]:text-foreground size-8 rounded-full"
      >
        <motion.span
          aria-hidden="true"
          animate={{ rotate: open ? 45 : 0 }}
          transition={reduce ? { duration: 0 } : SPRING_SWAP}
          className="flex"
        >
          <Plus className="size-4" />
        </motion.span>
      </Button>
    </DropdownMenuTrigger>
  );
}

function CommandOption({
  command,
  active,
  id,
  highlightId,
  glide,
  reduce,
  onHover,
  onPick,
}: {
  command: PromptCommand;
  active: boolean;
  id: string;
  highlightId: string;
  glide: boolean;
  reduce: boolean;
  onHover: () => void;
  onPick: () => void;
}) {
  return (
    <motion.button
      layout={reduce ? false : "position"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: ROW_OUT }}
      transition={ROW_MOVE}
      id={id}
      type="button"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Options of the custom command listbox above.
      role="option"
      aria-selected={active}
      tabIndex={-1}
      onPointerMove={() => {
        if (!active) {
          onHover();
        }
      }}
      onPointerDown={(event) => event.preventDefault()}
      onClick={onPick}
      className={cn(MENU_ITEM_CLASS, "text-foreground cursor-default gap-2.5")}
    >
      {active ? (
        <MenuItemHighlight
          layoutId={highlightId}
          reduce={reduce}
          instant={!glide}
        />
      ) : null}
      {command.icon ? (
        <span
          aria-hidden="true"
          className="text-muted-foreground flex shrink-0 [&_svg]:size-4"
        >
          {command.icon}
        </span>
      ) : null}
      <span className="shrink-0">{command.label}</span>
      {command.description ? (
        <span className="text-muted-foreground min-w-0 truncate text-xs">
          {command.description}
        </span>
      ) : null}
      <span className="text-muted-foreground/70 ml-auto shrink-0 font-mono text-xs">
        /{command.value}
      </span>
    </motion.button>
  );
}

function PromptActionsMenu({
  actions,
  onAction,
  disabled,
  reduce,
  t,
}: {
  actions: PromptAction[];
  onAction?: (action: string) => void;
  disabled: boolean;
  reduce: boolean;
  t: ReturnType<typeof useMessages<PromptInputMessages>>;
}) {
  const [actionsOpen, setActionsOpen] = useState(false);
  return (
    // The library menu: arrow keys and typeahead, a highlight that
    // glides between rows, and no animation when the keyboard opens it.
    <DropdownMenu open={actionsOpen} onOpenChange={setActionsOpen}>
      <Tooltip content={t("addToPrompt")} side="top">
        <AddButton
          open={actionsOpen}
          reduce={reduce}
          disabled={disabled}
          aria-label={t("addToPrompt")}
        />
      </Tooltip>
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={8}
        className="w-72"
      >
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.value}
            disabled={action.disabled}
            onSelect={() => onAction?.(action.value)}
            textValue={
              typeof action.label === "string" ? action.label : undefined
            }
            className="items-start"
          >
            {action.icon ? (
              <span aria-hidden="true" className="mt-0.5 flex shrink-0">
                {action.icon}
              </span>
            ) : null}
            {/* One line each: a menu row is read at a glance. */}
            <span className="min-w-0 flex-1">
              <span className="block truncate">{action.label}</span>
              {action.description ? (
                <span className="text-muted-foreground block truncate text-xs leading-4">
                  {action.description}
                </span>
              ) : null}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PromptModelMenu({
  models,
  value,
  onChange,
  disabled,
  reduce,
  t,
}: {
  models: PromptModel[];
  value: string | undefined;
  onChange: (value: string) => void;
  disabled: boolean;
  reduce: boolean;
  t: ReturnType<typeof useMessages<PromptInputMessages>>;
}) {
  const [modelsOpen, setModelsOpen] = useState(false);
  const currentModel = models.find((option) => option.value === value);
  return (
    // The same menu as the plus: a model is a pick from a short list,
    // with the check at the end of the chosen row.
    <DropdownMenu open={modelsOpen} onOpenChange={setModelsOpen}>
      <DropdownMenuTrigger disabled={disabled}>
        <button
          type="button"
          disabled={disabled}
          className="text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-ring data-[state=open]:bg-foreground/[0.06] data-[state=open]:text-foreground inline-flex h-8 max-w-52 min-w-0 items-center gap-1.5 rounded-full px-3 text-xs transition-colors outline-none focus-visible:ring-2 disabled:pointer-events-none"
        >
          {currentModel?.icon ? (
            <span
              aria-hidden="true"
              className="flex size-4 shrink-0 items-center justify-center [&_svg]:size-3.5"
            >
              {currentModel.icon}
            </span>
          ) : null}
          <span className="truncate">
            {currentModel?.label ?? t("chooseModel")}
          </span>
          <motion.span
            aria-hidden="true"
            animate={{ rotate: modelsOpen ? 180 : 0 }}
            transition={reduce ? { duration: 0 } : SPRING_SWAP}
            className="flex shrink-0"
          >
            <ChevronDown className="size-3.5" />
          </motion.span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={8}
        className="w-56"
      >
        <DropdownMenuRadioGroup value={value ?? ""} onValueChange={onChange}>
          {models.map((option) => (
            <DropdownMenuRadioItem
              key={option.value}
              value={option.value}
              disabled={option.disabled}
              closeOnSelect
              textValue={
                typeof option.label === "string" ? option.label : undefined
              }
            >
              {option.icon ? (
                <span aria-hidden="true" className="flex shrink-0">
                  {option.icon}
                </span>
              ) : null}
              <span className="min-w-0 truncate">{option.label}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PromptSendButton({
  loading,
  canSubmit,
  onStop,
  reduce,
  t,
}: {
  loading: boolean;
  canSubmit: boolean;
  onStop?: () => void;
  reduce: boolean;
  t: ReturnType<typeof useMessages<PromptInputMessages>>;
}) {
  return (
    <span className="relative ml-auto flex">
      <Tooltip content={loading ? t("stop") : t("send")} side="top">
        <Button
          type={loading ? "button" : "submit"}
          size="icon"
          disabled={loading ? !onStop : !canSubmit}
          aria-label={loading ? t("stop") : t("send")}
          onClick={loading ? onStop : undefined}
          className={cn(
            "size-8 rounded-full",
            // Nothing to send: a quiet gray chip, not a dimmed primary. It
            // lights up the moment there is a prompt.
            !loading &&
              !canSubmit &&
              "bg-foreground/[0.06] text-muted-foreground disabled:opacity-100"
          )}
        >
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={loading ? "stop" : "send"}
              // A little blur melts the arrow into the square, so the swap
              // reads as one icon changing rather than two crossing.
              initial={
                reduce
                  ? { opacity: 1 }
                  : { opacity: 0, y: 3, scale: 0.8, filter: "blur(2px)" }
              }
              animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
              exit={
                reduce
                  ? { opacity: 0 }
                  : { opacity: 0, y: -3, scale: 0.8, filter: "blur(2px)" }
              }
              transition={reduce ? { duration: 0 } : SPRING_SWAP}
              className="grid place-items-center"
            >
              {loading ? (
                <Square className="size-3 fill-current" />
              ) : (
                <ArrowUp className="size-4" />
              )}
            </motion.span>
          </AnimatePresence>
        </Button>
      </Tooltip>
      {/* While the agent works, a thin arc circles the stop button. */}
      <AnimatePresence>
        {loading ? (
          <motion.svg
            key="working"
            aria-hidden="true"
            viewBox="0 0 40 40"
            initial={{ opacity: 0, scale: reduce ? 1 : 0.9 }}
            animate={{ opacity: 1, scale: 1, rotate: reduce ? 0 : 360 }}
            exit={{
              opacity: 0,
              transition: { duration: 0.15, ease: EASE_OUT },
            }}
            transition={{
              opacity: { duration: 0.2, ease: EASE_OUT },
              scale: { duration: 0.2, ease: EASE_OUT },
              rotate: {
                duration: 1,
                ease: "linear",
                repeat: Number.POSITIVE_INFINITY,
              },
            }}
            className="text-primary pointer-events-none absolute -inset-1 size-10"
          >
            <circle
              cx="20"
              cy="20"
              r="19"
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.15}
              strokeWidth="1.5"
            />
            <circle
              cx="20"
              cy="20"
              r="19"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeDasharray="30 90"
            />
          </motion.svg>
        ) : null}
      </AnimatePresence>
    </span>
  );
}

/** Slash commands: the word before the caret, when it starts with `/`. */
function slashMatches(
  commands: PromptCommand[],
  currentValue: string,
  caret: number
) {
  const slash = commands.length
    ? /(?:^|\s)\/(?<command>[\w-]*)$/u.exec(currentValue.slice(0, caret))
    : null;
  if (!slash) {
    return { query: "", slashAt: -1, matches: NO_COMMANDS };
  }
  const slashCommand = slash.groups?.command ?? "";
  const query = slashCommand.toLowerCase();
  return {
    query,
    slashAt: caret - slashCommand.length - 1,
    matches: commands.filter(
      (command) =>
        command.value.toLowerCase().includes(query) ||
        command.label.toLowerCase().includes(query)
    ),
  };
}

function CommandList({
  listId,
  label,
  reduce,
  children,
}: {
  listId: string;
  label: string;
  reduce: boolean;
  children: ReactNode;
}) {
  return (
    <motion.div
      key="commands"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={
        reduce
          ? { opacity: 0, pointerEvents: "none", transition: LIST_OUT }
          : {
              opacity: 0,
              y: 4,
              pointerEvents: "none",
              transition: LIST_OUT,
            }
      }
      transition={LIST_IN}
      className="absolute inset-x-0 bottom-full z-20 mb-2 origin-bottom-left"
    >
      <ClipResizeFrame edge="top" contentClassName="p-2">
        <div
          id={listId}
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A filtered command list under the textarea; a native <select> can't stay open while typing.
          role="listbox"
          aria-label={label}
          className="relative max-h-60 overflow-y-auto overscroll-contain"
        >
          <AnimatePresence initial={false} mode="popLayout">
            {children}
          </AnimatePresence>
        </div>
      </ClipResizeFrame>
    </motion.div>
  );
}

function initialModel(defaultModel: string | undefined, models: PromptModel[]) {
  return defaultModel ?? models[0]?.value;
}

function canSend(
  value: string,
  disabled: boolean | undefined,
  loading: boolean
) {
  return Boolean(value.trim()) && !disabled && !loading;
}

function promptNames(
  t: ReturnType<typeof useMessages<PromptInputMessages>>,
  placeholder: string | undefined,
  ariaLabel: string | undefined
) {
  return {
    placeholder: placeholder ?? t("placeholder"),
    "aria-label": ariaLabel ?? t("label"),
  };
}

function commandAria({
  hasCommands,
  listId,
  activeId,
}: {
  hasCommands: boolean;
  listId: string | undefined;
  activeId: string | undefined;
}) {
  return {
    "aria-autocomplete": hasCommands ? ("list" as const) : undefined,
    "aria-controls": listId,
    "aria-activedescendant": activeId,
  };
}
