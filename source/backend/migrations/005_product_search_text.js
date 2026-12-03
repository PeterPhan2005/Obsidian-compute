export async function up(knex) {
  await knex.raw(`
    CREATE FUNCTION product_search_text(input text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
      SELECT trim(regexp_replace(
        lower(translate(
          regexp_replace(normalize(input, NFD), U&'[\\0300-\\036f]', '', 'g'),
          'đĐ', 'dD'
        ) COLLATE pg_c_utf8),
        '[^[:alnum:]]+', ' ', 'g'
      ));
    $$;

    CREATE FUNCTION product_search_tags(input jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
      SELECT product_search_text(array_to_string(
        ARRAY(SELECT jsonb_array_elements_text(input)), ' '
      ));
    $$;
  `);
}

export async function down(knex) {
  await knex.raw(`
    DROP FUNCTION product_search_tags(jsonb);
    DROP FUNCTION product_search_text(text);
  `);
}
