"""Check the transformed SAM template locally using the SAM CLI Python environment."""

import copy
import os
from pathlib import Path

import yaml
from samtranslator.translator.transform import transform

if not __debug__:
    raise RuntimeError("Run infrastructure checks without Python optimization")

os.environ["AWS_EC2_METADATA_DISABLED"] = "true"
os.environ.setdefault("AWS_DEFAULT_REGION", "ap-south-1")

template = yaml.safe_load(Path(".aws-sam/build/template.yaml").read_text(encoding="utf8"))
params = template["Parameters"]
conditions = template["Conditions"]
source = template["Resources"]
function = source["ApiFunction"]["Properties"]
assert function["CodeUri"].rstrip("/") == "ApiFunction"
# The translator expects a packaged URI. This is only an in-memory string.
function["CodeUri"] = "s3://local-template-check/handler.zip"
resources = transform(copy.deepcopy(template), {}, None)["Resources"]


def props(key):
    return resources[key]["Properties"]


def ref(key):
    return {"Ref": key}


# No unprotected scenario routes or unscoped function permissions.
api = props("HttpApi")["Body"]
security = api["components"]["securitySchemes"]["Coordinator"]["x-amazon-apigateway-authorizer"]
assert security["identitySource"] == "$request.header.Authorization"
assert security["jwtConfiguration"] == {
    "audience": [ref("WebClient")],
    "issuer": {"Fn::GetAtt": ["Pool", "ProviderURL"]},
}
spec = yaml.safe_load(Path("docs/openapi.yaml").read_text(encoding="utf8"))
routes = {(path, verb) for path, methods in api["paths"].items() for verb in methods}
assert routes == {(path, verb) for path, methods in spec["paths"].items() for verb in methods}
assert len(routes) == 9 and ("/health", "get") in routes
permissions = [r["Properties"] for r in resources.values() if r["Type"] == "AWS::Lambda::Permission"]
assert len(permissions) == len(routes)
allowed = set()
for permission in permissions:
    assert permission["Principal"] == "apigateway.amazonaws.com"
    assert permission["Action"] == "lambda:InvokeFunction"
    assert permission["FunctionName"] == ref("ApiFunction")
    arn, bindings = permission["SourceArn"]["Fn::Sub"]
    assert bindings["__ApiId__"] == ref("HttpApi")
    allowed.add(arn.split("${__Stage__}/")[-1])
for path, verb in routes:
    required = [{"NONE": []}] if path == "/health" else [{"Coordinator": ["wintershield/dispatch"]}]
    assert api["paths"][path][verb]["security"] == required
    assert verb.upper() + path.replace("{id}", "*") in allowed

cors = api["x-amazon-apigateway-cors"]
assert cors["allowOrigins"] == ["http://127.0.0.1:5173"]
assert set(cors["allowMethods"]) == {"GET", "POST"}
assert set(cors["allowHeaders"]) == {"Authorization", "Content-Type", "Idempotency-Key", "X-Plan-Revision"}
assert source["HttpApi"]["Properties"]["CorsConfiguration"]["AllowOrigins"] == [ref("WebOrigin")]
assert props("Pool")["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"]
assert props("Coordinators")["GroupName"] == "coordinator"
client = props("WebClient")
assert client["GenerateSecret"] is False and client["AllowedOAuthFlows"] == ["code"]
assert client["AllowedOAuthScopes"] == ["openid", "wintershield/dispatch"]
assert client["CallbackURLs"] == [ref("CallbackUrl")] and client["LogoutURLs"] == [ref("LogoutUrl")]
assert props("LoginDomain")["ManagedLoginVersion"] == 2
assert props("LoginBranding")["ClientId"] == ref("WebClient")
assert {"ApiUrl", "PoolId", "CognitoDomain", "CognitoIssuer", "CognitoClientId", "WebOrigin",
        "RedirectUri", "LogoutUri", "ApiLogGroupName", "TableName"} <= template["Outputs"].keys()

stage = props("HttpApiApiGatewayDefaultStage")
assert stage["DefaultRouteSettings"] == {
    "ThrottlingBurstLimit": ref("ApiBurstLimit"), "ThrottlingRateLimit": ref("ApiRateLimit")
}
assert stage["RouteSettings"]["POST /v1/briefings"] == {
    "ThrottlingRateLimit": 1, "ThrottlingBurstLimit": 2
}
fn = props("ApiFunction")
assert fn["Runtime"] == "nodejs22.x" and fn["Timeout"] == ref("FunctionTimeout")
assert str(params["ReservedConcurrency"]["Default"]) == "0"
assert conditions["ReserveCapacity"] == {"Fn::Not": [{"Fn::Equals": [ref("ReservedConcurrency"), "0"]}]}
assert fn["ReservedConcurrentExecutions"]["Fn::If"] == [
    "ReserveCapacity", ref("ReservedConcurrency"), ref("AWS::NoValue")
]
assert fn["LoggingConfig"]["LogGroup"] == ref("ApiLogGroup")
assert props("ApiLogGroup")["RetentionInDays"] == 7
for key in ["WinterShieldData", "ApiLogGroup"]:
    assert resources[key]["DeletionPolicy"] == resources[key]["UpdateReplacePolicy"] == "Retain"
table = props("WinterShieldData")
assert table["BillingMode"] == "PAY_PER_REQUEST"
assert table["TimeToLiveSpecification"] == {"AttributeName": "expiresAt", "Enabled": True}
assert table["KeySchema"] == [{"AttributeName": "PK", "KeyType": "HASH"}, {"AttributeName": "SK", "KeyType": "RANGE"}]


def actions(statement):
    value = statement["Action"]
    return set(value if isinstance(value, list) else [value])


def statements(role):
    assert not props(role).get("ManagedPolicyArns")
    return [s for policy in props(role)["Policies"] for s in policy["PolicyDocument"]["Statement"]]


assert params["SeedOperatorRole"]["Default"] == ""
assert resources["SeedRole"]["Condition"] == "EnableSeedRole"
assert props("SeedRole")["AssumeRolePolicyDocument"]["Statement"][0]["Principal"]["AWS"] == {
    "Fn::Sub": "arn:${AWS::Partition}:iam::${AWS::AccountId}:role/${SeedOperatorRole}"
}
seed = statements("SeedRole")
assert [actions(s) for s in seed] == [{"dynamodb:Query"}, {"dynamodb:PutItem"}]
runtime = statements("ApiRole")
assert len(runtime) == 5
assert actions(runtime[-1]) == {"logs:CreateLogStream", "logs:PutLogEvents"}
assert runtime[-1]["Resource"] == {"Fn::GetAtt": ["ApiLogGroup", "Arn"]}
assert [actions(s) for s in runtime[:-1]] == [
    {"dynamodb:GetItem", "dynamodb:Query"}, {"dynamodb:GetItem"},
    {"dynamodb:ConditionCheckItem", "dynamodb:UpdateItem"}, {"dynamodb:PutItem"}
]
for statement in seed + runtime[:-1]:
    assert statement["Effect"] == "Allow"
    assert statement["Resource"] == {"Fn::GetAtt": ["WinterShieldData", "Arn"]}
    if actions(statement) - {"dynamodb:GetItem", "dynamodb:Query"}:
        assert statement["Condition"]["StringEquals"]["dynamodb:EnclosingOperation"] == "TransactWriteItems"
for statement in seed + [runtime[0], runtime[2]]:
    assert statement["Condition"]["ForAllValues:StringEquals"]["dynamodb:LeadingKeys"] == ["SCENARIO#demo-v1"]
assert runtime[1]["Condition"]["ForAllValues:StringLike"]["dynamodb:LeadingKeys"] == ["IDEMP#*"]
assert runtime[3]["Condition"]["ForAllValues:StringLike"]["dynamodb:LeadingKeys"] == ["SCENARIO#demo-v1", "IDEMP#*"]

assert params["BedrockEnabled"]["Default"] == "false"
assert conditions["EnableBedrock"] == {"Fn::Equals": [ref("BedrockEnabled"), "true"]}
assert resources["BriefingPolicy"]["Condition"] == "EnableBedrock"
assert props("BriefingPolicy")["Roles"] == [ref("ApiRole")]
rules = props("BriefingPolicy")["PolicyDocument"]["Statement"]
assert len(rules) == 2 and "*" not in str(rules)
assert rules[0]["Action"] == "bedrock:InvokeModel"
assert rules[0]["Resource"][0]["Fn::Sub"].endswith(":project/default")
condition, profile, model = rules[0]["Resource"][1]["Fn::If"]
assert condition == "UseProfile"
assert profile["Fn::Sub"].endswith(":${AWS::AccountId}:${BedrockTargetType}/${BedrockModelId}")
assert model["Fn::Sub"].endswith("::foundation-model/${BedrockModelId}")
condition, underlying, omit = rules[1]["Fn::If"]
assert condition == "UseProfile" and omit == ref("AWS::NoValue")
assert underlying["Action"] == "bedrock:InvokeModel"
assert underlying["Condition"]["StringEquals"]["bedrock:InferenceProfileArn"] == profile
assert underlying["Resource"] == {"Fn::Split": [",", ref("BedrockProfileModels")]}
print("Verified nine routes, authorization, throttling, IAM, retention and conditional features offline.")
