Pod::Spec.new do |s|
  s.name           = 'GrowAppBlock'
  s.version        = '0.1.0'
  s.summary        = 'Gibt Webseiten frei, während Deep Work andere Apps sperrt.'
  s.description    = s.summary
  s.author         = 'Grow'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'ManagedSettings'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = '**/*.{h,m,mm,swift}'
end
