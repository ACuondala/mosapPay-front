import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getErrorMessage } from "@/integrations/api/client";
import { farmerProfileApi, type DependentPayload, type ProfileDependent, type ProfileOptions } from "@/integrations/api/farmerProfile";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { dependentSchema, farmerMaxBirthDate } from "@/lib/formValidation";

interface DependentRegistrationFormProps {
  farmerId: string;
  options: Pick<ProfileOptions, "relationships" | "education_levels">;
  onSuccess: () => void;
  /** Dependente a alterar; sem ele, regista um novo. */
  editData?: ProfileDependent | null;
}

const EMPTY_FORM = { name: "", relationship: "", gender: "", birth_date: "", education: "", occupation: "" };

/** A idade é calculada pela API a partir da data de nascimento. */
const DependentRegistrationForm = ({ farmerId, options, onSuccess, editData }: DependentRegistrationFormProps) => {
  const isEditing = !!editData;
  const relationships = options.relationships;
  const educationLevels = options.education_levels;
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const initial = editData ? {
    name: editData.name,
    relationship: editData.relationship,
    gender: editData.gender ?? "",
    birth_date: editData.birth_date ?? "",
    education: editData.education ?? "",
    occupation: editData.occupation ?? "",
  } : EMPTY_FORM;

  useEffect(() => {
    setForm(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editData?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Na alteração, uma data de nascimento antiga que não mude não é revalidada
    // (a API também só valida os campos enviados).
    const birthChanged = !isEditing || form.birth_date !== initial.birth_date;
    const validation = dependentSchema.safeParse(birthChanged ? form : { ...form, birth_date: "" });
    if (!validation.success) {
      toast.error(validation.error.errors[0].message);
      return;
    }

    const payload: DependentPayload = {
      name: form.name.trim(),
      relationship: form.relationship,
      gender: (form.gender || null) as "M" | "F" | null,
      birth_date: form.birth_date || null,
      education: form.education || null,
      occupation: form.occupation || null,
    };

    setLoading(true);
    try {
      if (isEditing) {
        // Só os campos alterados.
        const changed = Object.fromEntries(
          Object.entries(payload).filter(([key, value]) => (value ?? "") !== (initial[key as keyof typeof initial] ?? "")),
        ) as DependentPayload;
        if (Object.keys(changed).length > 0) await farmerProfileApi.updateDependent(editData!.id, changed);
        toast.success("Dependente actualizado com sucesso!");
      } else {
        await farmerProfileApi.createDependent(farmerId, payload);
        toast.success("Dependente registado com sucesso!");
        setForm(EMPTY_FORM);
      }
      onSuccess();
    } catch (err) {
      toast.error(`Erro ao ${isEditing ? "actualizar" : "registar"} dependente: ` + getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 py-2">
      <div className="space-y-2">
        <Label>Nome Completo *</Label>
        <Input
          placeholder="Nome do dependente"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Parentesco *</Label>
          <Select value={form.relationship} onValueChange={(v) => setForm({ ...form, relationship: v })}>
            <SelectTrigger><SelectValue placeholder="Selecionar" /></SelectTrigger>
            <SelectContent>
              {relationships.map((r) => (
                <SelectItem key={r} value={r}>{r}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Género</Label>
          <Select value={form.gender} onValueChange={(v) => setForm({ ...form, gender: v })}>
            <SelectTrigger><SelectValue placeholder="Selecionar" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="M">Masculino</SelectItem>
              <SelectItem value="F">Feminino</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Data de Nascimento</Label>
          <Input
            type="date"
            min="1900-01-02"
            max={farmerMaxBirthDate()}
            value={form.birth_date}
            onChange={(e) => setForm({ ...form, birth_date: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label>Escolaridade</Label>
          <Select value={form.education} onValueChange={(v) => setForm({ ...form, education: v })}>
            <SelectTrigger><SelectValue placeholder="Selecionar" /></SelectTrigger>
            <SelectContent>
              {educationLevels.map((e) => (
                <SelectItem key={e} value={e}>{e}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label>Ocupação</Label>
        <Input
          placeholder="Ex: Estudante, Agricultor..."
          value={form.occupation}
          onChange={(e) => setForm({ ...form, occupation: e.target.value })}
        />
      </div>
      <Button type="submit" disabled={loading} className="w-full">
        {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
        {isEditing ? "Guardar Alterações" : "Registar Dependente"}
      </Button>
    </form>
  );
};

export default DependentRegistrationForm;
