import { EmptyState, Section } from "./Section";

interface DiagnosisCardProps {
  diagnosis: string | null;
}

export function DiagnosisCard({ diagnosis }: DiagnosisCardProps) {
  return (
    <Section title="Diagnosis">
      {diagnosis ? (
        <p className="text-xl font-bold text-ink">{diagnosis}</p>
      ) : (
        <EmptyState>Say &ldquo;Write parchi&rdquo; to start dictation.</EmptyState>
      )}
    </Section>
  );
}
