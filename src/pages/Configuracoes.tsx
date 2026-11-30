import { useEffect, useMemo, useState } from "react";
import { Settings, Globe, Bell, Shield, Database, Save, Loader2, Smartphone, Undo2, Check, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useSettings, useSettingsOverview, useUpdateSettings } from "@/hooks/useSettings";
import type { ApiSetting, SettingValue } from "@/integrations/api/settings";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { cn } from "@/lib/utils";

/** Ícone de cada grupo; um grupo novo na API aparece com o ícone genérico. */
const GROUP_ICONS: Record<string, LucideIcon> = {
  organization: Settings,
  campaign: Globe,
  notifications: Bell,
  sync: Database,
  payments: Smartphone,
};

type Draft = Record<string, SettingValue>;

const valuesOf = (settings: ApiSetting[]): Draft =>
  Object.fromEntries(settings.map((s) => [s.key, s.value]));

/** Compara também listas (multiselect) pelo conteúdo. */
const sameValue = (a: SettingValue | undefined, b: SettingValue | undefined) => JSON.stringify(a) === JSON.stringify(b);

interface FieldProps {
  setting: ApiSetting;
  value: SettingValue;
  error?: string;
  readOnly: boolean;
  onChange: (value: SettingValue) => void;
}

const SettingField = ({ setting, value, error, readOnly, onChange }: FieldProps) => {
  const id = `setting-${setting.key}`;
  const hint = error ? (
    <p className="text-[11px] text-destructive">{error}</p>
  ) : setting.description && setting.type !== "boolean" ? (
    <p className="text-[11px] text-muted-foreground">{setting.description}</p>
  ) : null;

  if (setting.type === "boolean") {
    return (
      <div className="flex items-center justify-between gap-4">
        <div>
          <Label htmlFor={id} className="text-sm font-medium">{setting.label}</Label>
          {setting.description && <p className="text-xs text-muted-foreground">{setting.description}</p>}
          {error && <p className="text-[11px] text-destructive">{error}</p>}
        </div>
        <Switch id={id} checked={value === true} onCheckedChange={onChange} disabled={readOnly} />
      </div>
    );
  }

  if (setting.type === "multiselect") {
    const options = setting.options ?? [];
    const selected = Array.isArray(value) ? value : [];
    const toggle = (option: string) => {
      const next = selected.includes(option) ? selected.filter((v) => v !== option) : [...selected, option];
      // Mantém a ordem das opções da API.
      onChange(options.map((o) => String(o.value)).filter((v) => next.includes(v)));
    };

    return (
      <div className="space-y-1.5">
        <Label className="text-xs">{setting.label}</Label>
        <div role="group" aria-label={setting.label} className="flex flex-wrap gap-2">
          {options.map((option) => {
            const optionValue = String(option.value);
            const active = selected.includes(optionValue);
            return (
              <button
                key={optionValue}
                type="button"
                role="checkbox"
                aria-checked={active}
                disabled={readOnly}
                onClick={() => toggle(optionValue)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-70",
                  active
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-input bg-background/70 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                {active && <Check className="h-3.5 w-3.5" />}
                {option.label}
              </button>
            );
          })}
        </div>
        {hint}
      </div>
    );
  }

  if (setting.type === "select") {
    const options = setting.options ?? [];
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id} className="text-xs">{setting.label}</Label>
        <Select
          value={value === null ? undefined : String(value)}
          // Devolve o valor com o tipo da opção (ex.: 15, não "15").
          onValueChange={(v) => onChange(options.find((o) => String(o.value) === v)?.value ?? v)}
          disabled={readOnly}
        >
          <SelectTrigger id={id}><SelectValue placeholder="Escolha…" /></SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={String(option.value)} value={String(option.value)}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hint}
      </div>
    );
  }

  const isNumber = setting.type === "integer";
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {setting.label}
        {setting.unit && ` (${setting.unit})`}
      </Label>
      <Input
        id={id}
        type={isNumber ? "number" : setting.type === "email" ? "email" : setting.type === "phone" ? "tel" : "text"}
        min={setting.min ?? undefined}
        max={setting.max ?? undefined}
        value={value === null ? "" : String(value)}
        onChange={(e) => {
          const raw = e.target.value;
          onChange(isNumber ? (raw === "" ? null : Number(raw)) : raw);
        }}
        readOnly={readOnly}
        aria-invalid={!!error}
      />
      {hint}
    </div>
  );
};

const Configuracoes = () => {
  const { hasPermission } = useAuth();
  const { data: settings, isLoading, isError } = useSettings();
  const { data: overview } = useSettingsOverview(hasPermission("settings.view"));
  const updateSettings = useUpdateSettings();

  const [draft, setDraft] = useState<Draft>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Sempre que a API devolve novos valores, o rascunho volta a ser o gravado.
  useEffect(() => {
    if (settings) setDraft(valuesOf(settings));
  }, [settings]);

  const groups = useMemo(() => {
    const map = new Map<string, { key: string; label: string; settings: ApiSetting[] }>();
    for (const setting of settings ?? []) {
      const group = map.get(setting.group) ?? { key: setting.group, label: setting.group_label, settings: [] };
      group.settings.push(setting);
      map.set(setting.group, group);
    }
    return [...map.values()];
  }, [settings]);

  const changed = useMemo(
    () => Object.fromEntries((settings ?? []).filter((s) => !sameValue(draft[s.key], s.value)).map((s) => [s.key, draft[s.key]])),
    [settings, draft],
  );
  const dirty = Object.keys(changed).length > 0;
  const readOnly = !hasPermission("settings.update");

  const update = (key: string, value: SettingValue) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      return Object.fromEntries(
        Object.entries(prev).filter(([field]) => field !== `settings.${key}` && !field.startsWith(`settings.${key}.`)),
      );
    });
  };

  const handleSave = () => {
    updateSettings.mutate(changed, {
      onSuccess: () => {
        setErrors({});
        toast({ title: "Configurações guardadas", description: "As alterações foram aplicadas com sucesso." });
      },
      onError: (err) => {
        setErrors(getFieldErrors(err));
        toast({ title: "Não foi possível guardar", description: getErrorMessage(err), variant: "destructive" });
      },
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError || !settings) {
    return (
      <div className="space-y-2">
        <h1 className="page-title">Configurações Gerais</h1>
        <p className="text-destructive text-sm">Não foi possível carregar as configurações. Tente novamente.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="page-title">Configurações Gerais</h1>
          <p className="text-muted-foreground text-sm mt-1">Parâmetros globais do sistema MOSAP3</p>
        </div>
        {!readOnly && (
          <div className="flex gap-2">
            {dirty && (
              <Button
                variant="ghost"
                className="gap-2"
                onClick={() => {
                  setDraft(valuesOf(settings));
                  setErrors({});
                }}
                disabled={updateSettings.isPending}
              >
                <Undo2 className="h-4 w-4" /> Descartar
              </Button>
            )}
            <Button className="gap-2" onClick={handleSave} disabled={!dirty || updateSettings.isPending}>
              {updateSettings.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Guardar Alterações
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {groups.map((group) => {
          const Icon = GROUP_ICONS[group.key] ?? Settings;
          return (
            <Card key={group.key} className="p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Icon className="h-4 w-4 text-primary" />
                {group.label}
              </div>
              <Separator />
              <div className="space-y-4">
                {group.settings.map((setting) => (
                  <SettingField
                    key={setting.key}
                    setting={setting}
                    value={draft[setting.key] ?? null}
                    error={
                      errors[`settings.${setting.key}`] ??
                      // Erros de um elemento de uma lista (ex.: settings.campanha.0).
                      Object.entries(errors).find(([field]) => field.startsWith(`settings.${setting.key}.`))?.[1]
                    }
                    readOnly={readOnly}
                    onChange={(value) => update(setting.key, value)}
                  />
                ))}
              </div>
            </Card>
          );
        })}

        {/* Segurança */}
        <Card className="p-6 space-y-4 lg:col-span-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Shield className="h-4 w-4 text-primary" />
            Segurança e Acesso
          </div>
          <Separator />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="border border-border rounded-lg p-4 text-center">
              <p className="text-2xl font-bold text-primary">{overview?.active_users ?? "..."}</p>
              <p className="text-xs text-muted-foreground mt-1">Utilizadores Activos</p>
            </div>
            <div className="border border-border rounded-lg p-4 text-center">
              <p className="text-2xl font-bold text-primary">{overview?.roles ?? "..."}</p>
              <p className="text-xs text-muted-foreground mt-1">Perfis de Acesso</p>
            </div>
            <div className="border border-border rounded-lg p-4 text-center">
              <p className="text-2xl font-bold text-primary">{overview?.provinces ?? "..."}</p>
              <p className="text-xs text-muted-foreground mt-1">Províncias Configuradas</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            A gestão detalhada de utilizadores e permissões está disponível nas páginas "Lista de Utilizadores" e "Perfis & Permissões" no menu lateral.
          </p>
        </Card>
      </div>
    </div>
  );
};

export default Configuracoes;
