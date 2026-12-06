//! Named dispatch over the analytical engine for the serve protobuf API.
//! Payloads are JSON bytes in, JSON bytes out; DTOs use camelCase field names
//! (serde rename_all = "camelCase"), matching the TypeScript facade.
//! rq:["../../../reqlan rq/cli/serve.rq".serve_proto_api]

use crate::api::{AnalysisError, AnalysisRuntime};
use crate::proto::{ServeApiRequest, ServeApiResponse};
use crate::types::{ExportRequestDto, SearchRequirementsOptions};
use serde::Deserialize;
use serde::Serialize;

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct SearchArgs {
    query: String,
    limit: Option<usize>,
    context: Vec<String>,
    katz: bool,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct ListArgs {
    limit: Option<usize>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct LocalGraphArgs {
    file_path: String,
    depth: Option<u32>,
}

/// Handle a named serve API call. The `name` selects the engine entry point;
/// `payload` carries a JSON-encoded argument object (empty object when unused).
pub fn dispatch(
    runtime: &mut AnalysisRuntime,
    request: ServeApiRequest,
) -> Result<ServeApiResponse, AnalysisError> {
    let response = match request.name.as_str() {
        "search" => {
            let args: SearchArgs = parse_json(&request.payload)?;
            let options = SearchRequirementsOptions { context: args.context, katz: args.katz };
            to_json_bytes(&runtime.search_requirements(
                &args.query,
                args.limit.unwrap_or(25),
                Some(&options),
            )?)?
        }
        "list_ideas" => {
            let args: ListArgs = parse_json(&request.payload)?;
            to_json_bytes(&runtime.list_requirements(args.limit.unwrap_or(50))?)?
        }
        "local_graph" => {
            let args: LocalGraphArgs = parse_json(&request.payload)?;
            if args.file_path.is_empty() {
                return Err(AnalysisError::Message("file_path is required".into()));
            }
            to_json_bytes(&runtime.get_local_graph(&args.file_path, args.depth.unwrap_or(2))?)?
        }
        "completion_status" => to_json_bytes(&runtime.get_completion_status()?)?,
        "katz_centrality" => to_json_bytes(&runtime.katz_centrality()?)?,
        "deprecation_impact" => to_json_bytes(&runtime.get_deprecation_impact()?)?,
        "export" => {
            let args: ExportRequestDto = parse_json(&request.payload)?;
            to_json_bytes(&runtime.export(args)?)?
        }
        name => {
            return Err(AnalysisError::Message(format!("unknown_serve_api: {name}")));
        }
    };
    Ok(ServeApiResponse { payload: response, interactions: Vec::new() })
}

fn parse_json<T: for<'de> Deserialize<'de> + Default>(payload: &[u8]) -> Result<T, AnalysisError> {
    if payload.is_empty() {
        return Ok(T::default());
    }
    serde_json::from_slice(payload)
        .map_err(|error| AnalysisError::Message(format!("bad_payload: {error}")))
}

fn to_json_bytes<T: Serialize>(value: &T) -> Result<Vec<u8>, AnalysisError> {
    serde_json::to_vec(value)
        .map_err(|error| AnalysisError::Message(format!("encode_error: {error}")))
}
