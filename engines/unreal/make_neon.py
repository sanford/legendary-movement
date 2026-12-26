# Makes Content/Course/Neon.uasset, the glowing grid the course is painted with. Only needed after changing it:
#   UnrealEditor-Cmd "$PWD/LegendaryDemo.uproject" -run=pythonscript -script="$PWD/make_neon.py" -EnablePlugins=PythonScriptPlugin -nullrhi
import unreal

E = unreal.MaterialEditingLibrary
if unreal.EditorAssetLibrary.does_asset_exist('/Game/Course/Neon'):
    unreal.EditorAssetLibrary.delete_asset('/Game/Course/Neon')
m = unreal.AssetToolsHelpers.get_asset_tools().create_asset('Neon', '/Game/Course', unreal.Material, unreal.MaterialFactoryNew())
m.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
m.set_editor_property('two_sided', True)

def node(kind, y):
    return E.create_material_expression(m, kind, -700, y)

place, facing, eye = node(unreal.MaterialExpressionWorldPosition, 0), node(unreal.MaterialExpressionVertexNormalWS, 100), node(unreal.MaterialExpressionCameraPositionWS, 200)
colour, glow = node(unreal.MaterialExpressionVectorParameter, 300), node(unreal.MaterialExpressionScalarParameter, 500)
colour.set_editor_property('parameter_name', 'Color')
colour.set_editor_property('default_value', unreal.LinearColor(0.1, 0.5, 1, 1))
glow.set_editor_property('parameter_name', 'Glow')

custom = E.create_material_expression(m, unreal.MaterialExpressionCustom, -300, 0)
custom.set_editor_property('output_type', unreal.CustomMaterialOutputType.CMOT_FLOAT3)
inputs = []
for name in ['Place', 'Facing', 'Eye', 'Colour', 'Glow']:
    one = unreal.CustomInput()
    one.set_editor_property('input_name', name)
    inputs.append(one)
custom.set_editor_property('inputs', inputs)
custom.set_editor_property('code', '''
// Lines every 64 inches, on the two axes that lie along the surface. Widened with distance so they never shimmer.
float3 P = Place / 162.56;
float3 W = max(fwidth(P), 0.0001);
float3 Near = abs(frac(P - 0.5) - 0.5) / W;
float3 Line3 = saturate(1.6 - Near) * saturate(1.2 - W * 2.5);
float3 Along = 1 - smoothstep(0.7, 0.95, abs(Facing));
float Lines = max(max(Line3.x * Along.x, Line3.y * Along.y), Line3.z * Along.z);
float Far = exp(-length(Place - Eye) / 14000);
float Side = 0.75 + 0.25 * Facing.z + 0.12 * Facing.x;
float3 Glass = Colour * 0.07 * Side + float3(0.004, 0.005, 0.012);
float3 Out = lerp(Glass + Colour * Lines * 0.8, Colour * 1.6, Glow);
return lerp(float3(0.006, 0.006, 0.02), Out, Far);
''')
for source, name in [(place, 'Place'), (facing, 'Facing'), (eye, 'Eye'), (colour, 'Colour'), (glow, 'Glow')]:
    assert E.connect_material_expressions(source, '', custom, name), name
assert E.connect_material_property(custom, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
assert unreal.EditorAssetLibrary.save_loaded_asset(m)
print('NEON SAVED')
