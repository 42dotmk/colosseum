# javac wants the file to be named after the public class, and java wants the class that has main. Comments and strings
# are skipped, and only types that are not inside another one count. Prints the file name and the class to run
java_names() {
  perl -0777 -ne '
    s{"""(?:\\.|[^\\])*?(?:"""|\z)|"(?:\\.|[^"\\\n])*"?|\x27(?:\\.|[^\x27\\\n])*\x27?|//[^\n]*|/\*.*?(?:\*/|\z)}{ }gs;
    my $name = qr/[\w\$\x80-\xff]{1,200}(?![\w\$\x80-\xff])/;
    my ($depth, $public, $type, $file, $main, $package) = (0, 0, "", "", "", "");
    while (/([{}])|\b(?:(public)|package\s+([\w.\$\x80-\xff]+)|(?:class|interface|enum|record)\s+($name)|(void\s+main)\s*\(\s*(?:\)|(?:final\s+)?(?:java\.lang\.)?String\b))/g) {
      if ($1) { $depth += $1 eq "{" ? 1 : -1 }
      elsif ($2) { $public = 1 if $depth == 0 }
      elsif ($3) { $package = "$3." if $depth == 0 }
      elsif ($4) { if ($depth == 0) { $type = $4; $file = $type if $public; $public = 0 } }
      elsif ($depth == 0) { $main ||= "Program"; $public = 0 }
      elsif ($depth == 1 && (!$main || $type eq $file)) { $main = $type }
    }
    $file ||= "Program";
    print "$file $package", $main || $file;
  ' "${SOLUTION}"
}
read -r FILE MAIN < <(java_names)
SOURCE="${FILE:-Program}.java"
COMPILE=(javac -J-XX:-UsePerfData -proc:none -encoding UTF-8 -d . "${SOURCE}")
RUN=(java -XX:+UseSerialGC -XX:-UsePerfData -Xss64m "-Xmx$(heap_mb 64)m" -cp /exc/program "${MAIN:-Program}")
OUT_OF_MEMORY='OutOfMemoryError'
