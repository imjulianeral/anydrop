[root] = System.argv()

patterns = [
  "lib/**/*.{ex,exs}",
  "config/**/*.{ex,exs}",
  "test/**/*.{ex,exs}",
  "priv/repo/**/*.{ex,exs}",
  "*.exs",
  ".formatter.exs"
]

lines =
  for pattern <- patterns,
      file <- Path.wildcard(Path.join(root, pattern), match_dot: true),
      {:ok, _ast, comments} <- [Code.string_to_quoted_with_comments(File.read!(file))],
      comments != [],
      into: %{} do
    {Path.relative_to(file, File.cwd!()), Enum.map(comments, & &1.line)}
  end

IO.puts(:json.encode(lines))
