export function getDifficultyColor(difficulty?: string) {
  switch (difficulty?.toLowerCase()) {
    case 'easy':
      return 'text-emerald-500';
    case 'medium':
      return 'text-amber-500';
    case 'hard':
      return 'text-red-500';
    default:
      return 'text-muted-foreground';
  }
}
