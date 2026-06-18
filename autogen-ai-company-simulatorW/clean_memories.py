import os
import json
import glob

memory_dir = '/home/moustafa/autogen-ai-company-simulator-main/autogen-ai-company-simulatorW/server/data/agent-memories'
files = glob.glob(os.path.join(memory_dir, '*.json'))

toxic_keys = [
    'read_file_tool_unavailable',
    'read_file_tool_error',
    'Missing Tool: read_file',
    'File Reading Strategy Constraint',
    'tool_usage_policy',
    'قيود استخدام الأدوات',
    'لغة التواصل المفضلة',
    'language_preference'
]

def is_toxic(item):
    key = item.get('key', '')
    value = item.get('value', '')
    
    # Check key against toxic list
    for tk in toxic_keys:
        if tk.lower() in key.lower():
            return True
            
    # Check if key or value mentions tool restriction
    value_lower = value.lower()
    key_lower = key.lower()
    
    # Arabic/English tool restrictions
    tool_rest_phrases = [
        'توقف عن استخدام الأدوات',
        'عدم استخدام الأدوات',
        'لا تستخدم الأدوات',
        'منع استخدام الأدوات',
        'stop using tools',
        'do not use tools',
        'no tools'
    ]
    for phrase in tool_rest_phrases:
        if phrase in value_lower or phrase in key_lower:
            return True
            
    # Arabic/English language preference restrictions (forcing Arabic)
    lang_phrases = [
        'لغة التواصل',
        'تقديم الإجابات باللغة العربية',
        'تلقي الإجابات باللغة العربية',
        'الإجابة النهائية باللغة العربية',
        'تقديم الإجابات والشروحات النهائية باللغة العربية',
        'language_preference',
        'language preference'
    ]
    for phrase in lang_phrases:
        if phrase in value_lower or phrase in key_lower:
            return True
            
    return False

for f in files:
    try:
        with open(f, 'r', encoding='utf-8') as file_obj:
            data = json.load(file_obj)
        if not isinstance(data, list):
            continue
        cleaned = [item for item in data if not is_toxic(item)]
        removed_count = len(data) - len(cleaned)
        if removed_count > 0:
            print(f'Cleaning {os.path.basename(f)}: removed {removed_count} toxic memories.')
            with open(f, 'w', encoding='utf-8') as file_obj:
                json.dump(cleaned, file_obj, indent=2, ensure_ascii=False)
        else:
            print(f'{os.path.basename(f)} is clean.')
    except Exception as e:
        print(f'Error processing {f}: {e}')
