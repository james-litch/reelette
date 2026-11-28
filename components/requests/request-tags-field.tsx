"use client"

import { Plus } from "lucide-react"
import { useEffect, useId, useState } from "react"

import { getRequestTags } from "@/app/rooms/[roomId]/requests-actions"
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from "@/components/ui/combobox"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"

export function RequestTagsField({
  roomId,
  initialTags = [],
  disabled,
  error,
}: {
  roomId: string
  initialTags?: string[]
  disabled: boolean
  error?: string
}) {
  const id = useId()
  const anchor = useComboboxAnchor()
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [tags, setTags] = useState(initialTags)
  const [query, setQuery] = useState("")

  useEffect(() => {
    let active = true
    getRequestTags(roomId)
      .catch(() => [])
      .then((names) => {
        if (active) setSuggestions(names)
      })
    return () => {
      active = false
    }
  }, [roomId])

  const typedTag = query.trim()
  const typedKey = typedTag.toLowerCase()
  const selected = new Set(tags.map((tag) => tag.toLowerCase()))
  const options = suggestions.filter((tag) => !selected.has(tag.toLowerCase()))
  const newTag =
    typedTag &&
    !selected.has(typedKey) &&
    !options.some((tag) => tag.toLowerCase() === typedKey)
      ? typedTag
      : null

  return (
    <Field data-disabled={disabled} data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>Tags</FieldLabel>
      <Combobox
        multiple
        name="tags"
        items={newTag ? [newTag, ...options] : options}
        value={tags}
        onValueChange={setTags}
        inputValue={query}
        onInputValueChange={setQuery}
        autoHighlight
        disabled={disabled}
      >
        <ComboboxChips ref={anchor}>
          {tags.map((tag) => (
            <ComboboxChip
              key={tag}
              className="max-w-full"
              removeLabel={`Remove ${tag}`}
            >
              <span className="truncate">{tag}</span>
            </ComboboxChip>
          ))}
          <ComboboxChipsInput
            id={id}
            className="min-w-40"
            placeholder="e.g. Christmas, Halloween"
            autoComplete="off"
            aria-invalid={Boolean(error)}
            aria-describedby={`${id}-description${error ? ` ${id}-error` : ""}`}
          />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxEmpty>
            {selected.has(typedKey)
              ? "Tag already added."
              : "Type to add a tag."}
          </ComboboxEmpty>
          <ComboboxList>
            {(tag: string) => (
              <ComboboxItem key={tag} value={tag}>
                {tag === newTag ? (
                  <>
                    <Plus aria-hidden="true" />
                    <span className="truncate">Add “{tag}”</span>
                  </>
                ) : (
                  <span className="truncate">{tag}</span>
                )}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <FieldDescription id={`${id}-description`}>
        Optional. Select an existing tag or type a new one and press Enter.
      </FieldDescription>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </Field>
  )
}
