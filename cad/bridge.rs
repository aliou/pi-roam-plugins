use std::collections::BTreeMap;

use wasm_bindgen::prelude::*;

const MAX_SOURCE_MAP_BYTES: usize = 4 * 1024 * 1024;
const MAX_SOURCE_BYTES: usize = 1024 * 1024;
const MAX_FILES: usize = 128;
const MAX_TRIANGLES: usize = 500_000;
const MAX_STEP_BYTES: usize = 16 * 1024 * 1024;

#[wasm_bindgen]
pub struct CadPart {
    id: String,
    name: String,
    color: String,
    positions: Vec<f32>,
}

#[wasm_bindgen]
impl CadPart {
    #[wasm_bindgen(getter)]
    pub fn id(&self) -> String {
        self.id.clone()
    }

    #[wasm_bindgen(getter)]
    pub fn name(&self) -> String {
        self.name.clone()
    }

    #[wasm_bindgen(getter)]
    pub fn color(&self) -> String {
        self.color.clone()
    }

    pub fn take_positions(&mut self) -> Vec<f32> {
        std::mem::take(&mut self.positions)
    }
}

#[wasm_bindgen]
pub struct CadResult {
    parts: Vec<CadPart>,
    step: Vec<u8>,
}

#[wasm_bindgen]
impl CadResult {
    pub fn take_parts(&mut self) -> Vec<CadPart> {
        std::mem::take(&mut self.parts)
    }

    pub fn take_step(&mut self) -> Vec<u8> {
        std::mem::take(&mut self.step)
    }
}

fn color_hex(color: Option<&str>) -> String {
    color
        .filter(|c| {
            c.len() == 7
                && c.starts_with('#')
                && c.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)
        })
        .unwrap_or("#a0a9b5")
        .to_ascii_lowercase()
}

fn model_error(err: partup::Error) -> JsError {
    JsError::new(&err.to_string())
}

fn valid_name(name: &str) -> bool {
    name.len() <= 255
        && !name.contains(['/', '\\', ':'])
        && !name.chars().any(char::is_control)
        && (name.ends_with(".asm") || name.ends_with(".part"))
}

#[wasm_bindgen]
pub fn compile_project(entry: &str, sources_json: &str) -> Result<CadResult, JsError> {
    if sources_json.len() > MAX_SOURCE_MAP_BYTES {
        return Err(JsError::new("CAD source map exceeds 4 MiB"));
    }
    let sources: BTreeMap<String, String> = serde_json::from_str(sources_json)?;
    if sources.len() > MAX_FILES {
        return Err(JsError::new("CAD project exceeds 128 files"));
    }
    for (name, source) in &sources {
        if !valid_name(name) {
            return Err(JsError::new(
                "CAD sources must have sibling .part or .asm names",
            ));
        }
        if source.len() > MAX_SOURCE_BYTES {
            return Err(JsError::new(&format!("{name}: CAD source exceeds 1 MiB")));
        }
    }
    if !sources.contains_key(entry) {
        return Err(JsError::new("CAD entry is missing from the source map"));
    }

    let mut remaining = MAX_TRIANGLES;
    let (parts, step) = if entry.ends_with(".asm") {
        let assembly = partup::compile_assembly_memory(entry, &sources).map_err(model_error)?;
        let parts = assembly
            .parts()
            .iter()
            .map(|(id, part)| {
                let positions = part
                    .prepare_preview()
                    .and_then(|preview| preview.triangle_positions(&mut remaining))
                    .map_err(|e| e.with_file(id))?;
                Ok(CadPart {
                    id: id.clone(),
                    name: part.name.clone(),
                    color: color_hex(part.color.as_deref()),
                    positions,
                })
            })
            .collect::<partup::Result<Vec<_>>>()
            .map_err(model_error)?;
        (parts, assembly.export_step())
    } else {
        let part = partup::compile_part_memory(entry, &sources).map_err(model_error)?;
        let positions = part
            .prepare_preview()
            .and_then(|preview| preview.triangle_positions(&mut remaining))
            .map_err(|e| model_error(e.with_file(entry)))?;
        let item = CadPart {
            id: entry.to_owned(),
            name: part.model().name.clone(),
            color: color_hex(part.model().metadata.color.as_deref()),
            positions,
        };
        (vec![item], part.export_ap214())
    };
    let step = step
        .map_err(|e| model_error(e.with_file(entry)))?
        .into_bytes();
    if step.len() > MAX_STEP_BYTES {
        return Err(JsError::new(&format!(
            "{entry}: CAD STEP export exceeds 16 MiB"
        )));
    }
    Ok(CadResult { parts, step })
}
