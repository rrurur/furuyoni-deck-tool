function Convert-TarotLeafName {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)]
    [string]$OfficialLeaf
  )

  $leaf = [System.IO.Path]::GetFileName($OfficialLeaf)
  $name = [System.IO.Path]::GetFileNameWithoutExtension($leaf)

  # Official AA variants use "_aa1" (not "_a1"). Preserve the whole form suffix.
  if ($name -match '^tarot_(\d+)(?:_.+)?_(?<form>aa\d+|a\d+)$') {
    return "tarot_$($Matches[1])_$($Matches.form).png"
  }

  # Base tarot files may include the character name between the number and extension.
  if ($name -match '^tarot_(\d+)(?:_.+)?$') {
    return "tarot_$($Matches[1]).png"
  }

  return $leaf
}
