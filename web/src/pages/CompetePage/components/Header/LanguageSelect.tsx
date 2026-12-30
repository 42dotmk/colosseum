import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import Language from '../../types/Language';

type LanguageSelectProps = {
  currentLanguage: string;
  setCurrentLanguage: (languageId: string) => void;
  languages: Language[];
};

export default function LanguageSelect({
  currentLanguage,
  setCurrentLanguage,
  languages,
}: LanguageSelectProps) {
  return (
    <>
      <Select value={currentLanguage} onValueChange={setCurrentLanguage}>
        <SelectTrigger aria-label="Programming language" className="h-9 w-[160px]">
          <SelectValue placeholder="Select language" />
        </SelectTrigger>
        <SelectContent>
          {languages.map((lang: Language) => (
            <SelectItem key={lang.documentId} value={lang.documentId}>
              {lang.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
